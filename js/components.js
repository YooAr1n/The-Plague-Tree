var app;

function showDevSpeed() {
	if (player.devSpeed == null) return false
	const speed = player.devSpeed instanceof Decimal ? player.devSpeed : new Decimal(player.devSpeed)
	return speed.gt(0) && !speed.eq(1)
}

function overlayHeadSnapshot() {
	const speed = getGameSpeed()
	const dev = showDevSpeed()
	const hasOff = player.offTime !== undefined
	const canGen = !!canGenPoints()
	return Object.freeze({
		gameTimeRates: !!options.gameTimeRates,
		speedText: format(speed),
		dev,
		devText: dev ? format(player.devSpeed) : "",
		hasOff,
		offText: hasOff ? formatTime(player.offTime.remain) : "",
		pointsSmall: player.points.lt('1e1000'),
		pointsText: format(player.points),
		nameShown: player.points.lt('1e1e6'),
		pointsName: modInfo.pointsName,
		canGen,
		rateText: canGen ? (tmp.other.oompsMag != 0 ? format(displayMeasuredRate(tmp.other.oomps)) + " OOM" + (tmp.other.oompsMag < 0 ? "^OOM" : tmp.other.oompsMag > 1 ? "^" + tmp.other.oompsMag : "") + "s" : formatSmall(displayRate(getPointGen()))) : "",
		things: Object.freeze((tmp.displayThings || []).slice()),
	})
}

function overlayHeadSnapSame(a, b) {
	for (const key in a) {
		if (key !== "things" && a[key] !== b[key]) return false
	}
	const x = a.things, y = b.things
	if (x.length !== y.length) return false
	for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
	return true
}

// Only reuse text slots for ordinary formatting tags. Entities, parser-normalized
// characters and context-sensitive markup need the browser's HTML parser.
const displayTag = /^<\/?(?:h[1-6]|span|b|strong|i|em|u|s|small|sub|sup|br|div|p|font)(?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*\s*\/?>$/i

function matchesDisplaySlots(parts, tags, nodes) {
	if (!tags || parts.length !== tags.length * 2 + 1) return false
	for (let i = 0; i < tags.length; i++) {
		if (parts[2 * i + 1] !== tags[i]) return false
	}
	for (let i = 0; i < nodes.length; i++) {
		const text = parts[2 * i]
		if (text.includes('<') || (nodes[i] === null) !== (text === '')) return false
	}
	return true
}

function rememberDisplaySlots(el, parts) {
	const tags = [], nodes = []
	const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
	for (let i = 0; i < parts.length; i += 2) {
		if (i > 0) {
			if (!displayTag.test(parts[i - 1])) return
			tags.push(parts[i - 1])
		}
		if (parts[i].includes('<')) return
		const node = parts[i] === '' ? null : walker.nextNode()
		if (parts[i] !== '' && (!node || node.nodeValue !== parts[i])) return
		nodes.push(node)
	}
	if (walker.nextNode()) return
	el._tagSig = tags
	el._textNodes = nodes
	if (tags.length === 2 && !parts[0] && parts[2] && !parts[4] && tags[1].startsWith('</')) {
		el._singlePrefix = tags[0]
		el._singleSuffix = tags[1]
	}
}

let htmlPatchTemplate
function patchHtmlInPlace(el, html) {
	if (html === el._lastHtml) return
	// Only reuse a parser-validated wrapper with one nonempty literal text slot.
	if (el._singlePrefix && typeof html === 'string') {
		const openEnd = html.indexOf('>'), closeStart = html.lastIndexOf('<')
		if (openEnd + 1 < closeStart && html.indexOf('<', openEnd + 1) === closeStart &&
			el._singlePrefix === html.slice(0, openEnd + 1) && el._singleSuffix === html.slice(closeStart) &&
			el.childNodes.length === 1 && el.firstChild.nodeType === Node.ELEMENT_NODE &&
			el.firstChild.childNodes.length === 1 && el.firstChild.firstChild.nodeType === Node.TEXT_NODE) {
			const text = html.slice(openEnd + 1, closeStart)
			if (!text.includes('&') && !text.includes('\r') && !text.includes('\0')) {
				el.firstChild.firstChild.nodeValue = text
				el._lastHtml = html
				return
			}
		}
	}
	const literal = typeof html === 'string' && !/[\r\0]|&(?:#|[a-z])/i.test(html)
	const plain = literal && html.indexOf('<') === -1
	const parts = literal && !plain ? html.split(/(<[^>]+>)/) : null
	if (plain) {
		el._singlePrefix = el._singleSuffix = null
		el._tagSig = el._textNodes = null
		if (html && el.childNodes.length === 1 && el.firstChild.nodeType === Node.TEXT_NODE) {
			el.firstChild.nodeValue = html
		} else el.textContent = html
	} else if (parts && matchesDisplaySlots(parts, el._tagSig, el._textNodes)) {
		for (let i = 0; i < el._textNodes.length; i++) {
			const node = el._textNodes[i], text = parts[2 * i]
			if (node && node.nodeValue !== text) node.nodeValue = text
		}
	} else {
		const tpl = htmlPatchTemplate || document.createElement('template')
		htmlPatchTemplate = null
		tpl.innerHTML = html ?? ''
		el._singlePrefix = el._singleSuffix = null
		el._tagSig = el._textNodes = null
		el.replaceChildren(...tpl.content.childNodes)
		if (parts) rememberDisplaySlots(el, parts)
		htmlPatchTemplate = tpl
	}
	el._lastHtml = html
}

// Shared by both Vue startup paths. Keep fractional display credit for rates
// that do not divide 60 evenly and refresh immediately after user actions.
function createDisplayGate() {
	let credit = 0, previousRate
	return function (rate, force = false) {
		if (force || rate !== previousRate) {
			previousRate = rate
			credit = 0
			return true
		}
		credit += rate
		if (credit < MAX_UPDATE_RATE) return false
		credit -= MAX_UPDATE_RATE
		return true
	}
}

// In the non-worker fallback Vue observes live game objects directly. Defer
// only Vue 2 render watchers, never computed invalidation or game callbacks.
function installDisplayRate() {
	const due = createDisplayGate()
	const pending = new Set()
	let defer = false
	Vue.mixin({
		mounted() {
			const watcher = this._watcher
			if (!watcher) return
			const update = watcher.update
			watcher.update = function () {
				if (defer) pending.add(this)
				else {
					if (pending.size) pending.delete(this)
					update.call(this)
				}
			}
		},
		beforeDestroy() { pending.delete(this._watcher) }
	})
	function resume() { defer = false }
	runDisplayTick = function () {
		defer = !due(getUpdateRate())
		try {
			tick()
		} finally {
			// Include reactive header/tooltip watchers flushed after tick().
			// Outside that flush, inputs and navigation remain immediate.
			if (defer) Vue.nextTick(resume)
			else if (pending.size) {
				for (const watcher of pending) watcher.update()
			}
		}
	}
}

function loadVue(workerDisplay = false) {
	if (!workerDisplay) installDisplayRate()
	Vue.directive('patch-html', {
		bind(el, binding) { patchHtmlInPlace(el, binding.value) },
		update(el, binding) { patchHtmlInPlace(el, binding.value) },
		unbind(el, binding, vnode, oldVnode, isDestroy) {
			// Vue can reuse a span for a branch with Vue-managed children.
			if (!isDestroy) {
				el.textContent = ''
				el._lastHtml = undefined
				el._tagSig = el._textNodes = null
			}
		}
	})
	for (const name of ['display-text', 'raw-html']) {
		Vue.component(name, {
			props: ['layer', 'data'],
			render(h) {
				// Read the prop during render so Vue 2 tracks it for the updated hook.
				this._renderedHtml = this._s(this.data)
				return h('span', { staticClass: 'instant' })
			},
			mounted() { patchHtmlInPlace(this.$el, this._renderedHtml) },
			updated() { patchHtmlInPlace(this.$el, this._renderedHtml) }
		})
	}

	// Blank space, data = optional height in px or pair with width and height in px
	Vue.component('blank', {
		props: ['layer', 'data'],
		template: `
			<div class = "instant">
			<div class = "instant" v-if="!data" v-bind:style="{'width': '8px', 'height': '17px'}"></div>
			<div class = "instant" v-else-if="Array.isArray(data)" v-bind:style="{'width': data[0], 'height': data[1]}"></div>
			<div class = "instant" v-else v-bind:style="{'width': '8px', 'height': data}"><br></div>
			</div>
		`
	})

	// Displays an image, data is the URL
	Vue.component('display-image', {
		props: ['layer', 'data'],
		template: `
			<img class="instant" v-bind:src= "data" v-bind:alt= "data">
		`
	})
		
	// data = an array of Components to be displayed in a row
	Vue.component('row', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `
		<div class="upgTable instant">
			<div class="upgRow">
				<div v-for="(item, index) in data">
				<div v-if="!Array.isArray(item)" v-bind:is="item" :layer= "layer" v-bind:style="tmp[layer].componentStyles[item]" :key="key + '-' + index"></div>
				<div v-else-if="item.length==3" v-bind:style="[tmp[layer].componentStyles[item[0]], (item[2] ? item[2] : {})]" v-bind:is="item[0]" :layer= "layer" :data= "item[1]" :key="key + '-' + index"></div>
				<div v-else-if="item.length==2" v-bind:is="item[0]" :layer= "layer" :data= "item[1]" v-bind:style="tmp[layer].componentStyles[item[0]]" :key="key + '-' + index"></div>
				</div>
			</div>
		</div>
		`
	})

	// data = an array of Components to be displayed in a column
	Vue.component('column', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `
		<div class="upgTable instant">
			<div class="upgCol">
				<div v-for="(item, index) in data">
					<div v-if="!Array.isArray(item)" v-bind:is="item" :layer= "layer" v-bind:style="tmp[layer].componentStyles[item]" :key="key + '-' + index"></div>
					<div v-else-if="item.length==3" v-bind:style="[tmp[layer].componentStyles[item[0]], (item[2] ? item[2] : {})]" v-bind:is="item[0]" :layer= "layer" :data= "item[1]" :key="key + '-' + index"></div>
					<div v-else-if="item.length==2" v-bind:is="item[0]" :layer= "layer" :data= "item[1]" v-bind:style="tmp[layer].componentStyles[item[0]]" :key="key + '-' + index"></div>
				</div>
			</div>
		</div>
		`
	})

	// data [other layer, tabformat for within proxy]
	Vue.component('layer-proxy', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `
		<div>
			<column :layer="data[0]" :data="data[1]" :key="key + 'col'"></column>
		</div>
		`
	})
	Vue.component('infobox', {
		props: ['layer', 'data'],
		template: `
		<div class="story instant" v-if="tmp[layer].infoboxes && tmp[layer].infoboxes[data]!== undefined && tmp[layer].infoboxes[data].unlocked" v-bind:style="[{'border-color': tmp[layer].color, 'border-radius': player.infoboxes[layer][data] ? 0 : '8px'}, tmp[layer].infoboxes[data].style]">
			<button class="story-title" v-bind:style="[{'background-color': tmp[layer].color}, tmp[layer].infoboxes[data].titleStyle]"
				v-on:click="player.infoboxes[layer][data] = !player.infoboxes[layer][data]">
				<span class="story-toggle">{{player.infoboxes[layer][data] ? "+" : "-"}}</span>
				<span v-patch-html="_s(tmp[layer].infoboxes[data].title ? tmp[layer].infoboxes[data].title : (tmp[layer].name))"></span>
			</button>
			<div v-if="!player.infoboxes[layer][data]" class="story-text" v-bind:style="tmp[layer].infoboxes[data].bodyStyle">
				<span v-patch-html="_s(tmp[layer].infoboxes[data].body ? tmp[layer].infoboxes[data].body : 'Blah')"></span>
			</div>
		</div>
		`
	})


	// Data = width in px, by default fills the full area
	Vue.component('h-line', {
		props: ['layer', 'data'],
			template:`
				<hr class="instant" v-bind:style="data ? {'width': data} : {}" class="hl">
			`
		})

	// Data = height in px, by default is bad
	Vue.component('v-line', {
		props: ['layer', 'data'],
		template: `
			<div class="instant" v-bind:style="data ? {'height': data} : {}" class="vl2"></div>
		`
	})

	Vue.component('challenges', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].challenges" class="upgTable">
		<div v-for="row in (data === undefined ? tmp[layer].challenges.rows : data)" class="upgRow">
		<div v-for="col in tmp[layer].challenges.cols">
					<challenge v-if="tmp[layer].challenges[row*10+col]!== undefined && tmp[layer].challenges[row*10+col].unlocked" :layer = "layer" :data = "row*10+col" v-bind:style="tmp[layer].componentStyles.challenge"></challenge>
				</div>
			</div>
		</div>
		`
	})

	// data = id
	// Optional singular names for correct pluralization of the goal:
	//   challenge.currencyDisplayNameSingular (when currencyDisplayName is used) or modInfo.pointsNameSingular
	Vue.component('challenge', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].challenges && tmp[layer].challenges[data]!== undefined && tmp[layer].challenges[data].unlocked && !(options.hideChallenges && (challengePointsMaxed(layer, data) || maxedChallenge(layer, data)) && !inChallenge(layer, data))"
			v-bind:class="['challenge', challengeStyle(layer, data), player[layer].activeChallenge === data ? 'resetNotify' : '']" v-bind:style="tmp[layer].challenges[data].style">
			<br><h3 v-patch-html="_s(tmp[layer].challenges[data].name)"></h3><br><br>
			<button v-bind:class="{ longUpg: true, can: true, [layer]: true }" v-bind:style="{'background-color': (tmp[layer].challenges[data].buttonColor) ? (tmp[layer].challenges[data].buttonColor) : tmp[layer].color}" v-on:click="startChallenge(layer, data)">{{challengeButtonText(layer, data)}}</button><br><br>
			<span key="challenge-full" v-if="layers[layer].challenges[data].fullDisplay" v-patch-html="_s(run(layers[layer].challenges[data].fullDisplay, layers[layer].challenges[data]))"></span>
			<span v-else>
				<span v-patch-html="_s(tmp[layer].challenges[data].challengeDescription)"></span><br>
				Goal:  <span key="challenge-goal" v-if="tmp[layer].challenges[data].goalDescription" v-patch-html="_s(tmp[layer].challenges[data].goalDescription)"></span><span v-else>{{goalText()}}</span><br>
				Reward: <span v-patch-html="_s(tmp[layer].challenges[data].rewardDescription)"></span><br>
				<span v-if="layers[layer].challenges[data].rewardDisplay!==undefined">Currently: <span v-patch-html="_s((tmp[layer].challenges[data].rewardDisplay) ? (run(layers[layer].challenges[data].rewardDisplay, layers[layer].challenges[data])) : format(tmp[layer].challenges[data].rewardEffect))"></span></span>
			</span>
			<node-mark :layer='layer' :data='challengePointsMaxed(layer, data) || tmp[layer].challenges[data].marked' :offset="20" :scale="1.5"></node-mark></span>

		</div>
		`,
		methods: {
			goalText() {
				const c = tmp[this.layer].challenges[this.data]
				const plural = c.currencyDisplayName ? c.currencyDisplayName : modInfo.pointsName
				const singular = c.currencyDisplayName ? c.currencyDisplayNameSingular : modInfo.pointsNameSingular
				const goal = c.currencyInternalName === "pointGen" ? displayRate(c.goal) : c.goal
				if (singular) return pluralize(goal, singular, plural)
				return format(goal) + " " + plural
			}
		}
	})

	Vue.component('upgrades', {
		props: ['layer', 'data'],
		computed: {
			visibleRows() {
				const upgrades = tmp[this.layer].upgrades
				if (!upgrades) return []
				const rows = this.data === undefined ? upgrades.rows : this.data
				// Use Vue's v-for iteration rules for numeric counts and explicit row lists.
				const cols = this._l(upgrades.cols, value => value)
				return this._l(rows, row => {
					const ids = []
					for (const col of cols) {
						const id = row * 10 + col
						if (upgrades[id] !== undefined) ids.push(id)
					}
					return ids
				})
			}
		},
		template: `
		<div v-if="tmp[layer].upgrades" class="upgTable">
			<div v-for="row in visibleRows" class="upgRow">
				<div v-for="id in row" :key="id"><div v-if="tmp[layer].upgrades[id].unlocked" class="upgAlign">
					<upgrade :layer="layer" :data="id" v-bind:style="tmp[layer].componentStyles.upgrade"></upgrade>
				</div></div>
			</div>
			<br>
		</div>
		`
	})

	// data = id
	// Optional singular names for correct pluralization of the cost:
	//   upgrade.currencyDisplayNameSingular (when currencyDisplayName is used) or layer.resourceSingular
	Vue.component('upg-effect', {
		props: ['layer', 'data'],
		computed: {
			text: {
				cache: false,
				get() {
					const btn = this.$el && this.$el.closest('button')
					if (btn && btn._offscreen && this._lastText !== undefined) return this._lastText
					const upg = layers[this.layer].upgrades[this.data]
					const fn = upg.effectDisplay
					return (this._lastText = this._s(isFunction(fn) ? fn.call(upg, null) : fn))
				}
			}
		},
		template: `<span v-patch-html="text"></span>`
	})


	Vue.component('upgrade', {
		props: ['layer', 'data'],
		computed: {
			upgState() {
				const { layer, data } = this
				const bought = hasUpgrade(layer, data)
				const canAfford = bought ? true : canAffordUpgrade(layer, data)
				const can = canAfford && !bought
				const locked = !canAfford && !bought
				const color = can ? tmp[layer].color : ''
				const extraStyle = tmp[layer].upgrades[data].style
				const prev = this._upgState
				if (prev && prev.bought === bought && prev.can === can && prev.locked === locked &&
					prev.color === color && prev.extraStyle === extraStyle) {
					return prev
				}
				const btnClass = {
					[layer]: true, tooltipBox: true, upg: true,
					bought, locked, can
				}
				const btnStyle = [
					can ? { 'background-color': color } : {},
					extraStyle
				]
				return (this._upgState = { bought, canAfford, can, locked, color, extraStyle, btnClass, btnStyle })
			}
		},
		data() { return { hovered: false } },
		template: `
		<button v-if="tmp[layer].upgrades && tmp[layer].upgrades[data]!== undefined && tmp[layer].upgrades[data].unlocked" :id='"upgrade-" + layer + "-" + data' v-on:click="buyUpg(layer, data)" @mouseenter="hovered = true" @mouseleave="hovered = false" v-bind:class="upgState.btnClass"
			v-bind:style="upgState.btnStyle">
			<span key="upgrade-full" v-if="layers[layer].upgrades[data].fullDisplay" v-patch-html="_s(run(layers[layer].upgrades[data].fullDisplay, layers[layer].upgrades[data]))"></span>
			<span v-else>
				<span v-if= "tmp[layer].upgrades[data].title"><h3 v-patch-html="_s(tmp[layer].upgrades[data].title)"></h3><br></span>
				<span v-patch-html="_s(tmp[layer].upgrades[data].description)"></span>
				<span v-if="layers[layer].upgrades[data].effectDisplay"><br>Currently: <upg-effect :layer="layer" :data="data"></upg-effect></span>
				<br><br>Cost: {{ costText() }}
			</span>
			<tooltip v-if="hovered && tmp[layer].upgrades[data].tooltip" :text="tmp[layer].upgrades[data].tooltip"></tooltip>

			</button>
		`,
		methods: {
			costText() {
				const t = tmp[this.layer]
				const u = t.upgrades[this.data]
				const plural = u.currencyDisplayName ? u.currencyDisplayName : t.resource
				const singular = u.currencyDisplayName ? u.currencyDisplayNameSingular : t.resourceSingular
				if (singular) return pluralizeWhole(u.cost, singular, plural)
				return formatWhole(u.cost) + " " + plural
			}
		}
	})

	Vue.component('milestones', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].milestones">
			<table>
				<tr v-for="id in (data === undefined ? Object.keys(tmp[layer].milestones) : data)" v-if="tmp[layer].milestones[id]!== undefined && tmp[layer].milestones[id].unlocked && milestoneShown(layer, id)">
					<milestone :layer = "layer" :data = "id" v-bind:style="tmp[layer].componentStyles.milestone"></milestone>
				</tr>
			</table>
			<br>
		</div>
		`
	})

	// data = id
	Vue.component('milestone', {
		props: ['layer', 'data'],
		template: `
		<td v-if="tmp[layer].milestones && tmp[layer].milestones[data]!== undefined && milestoneShown(layer, data) && tmp[layer].milestones[data].unlocked" v-bind:style="[tmp[layer].milestones[data].style]" v-bind:class="{milestone: !hasMilestone(layer, data), tooltipBox: true, milestoneDone: hasMilestone(layer, data)}">
			<h3 v-patch-html="_s(tmp[layer].milestones[data].requirementDescription)"></h3><br>
			<span v-patch-html="_s(run(layers[layer].milestones[data].effectDescription, layers[layer].milestones[data]))"></span><br>
			<tooltip v-if="tmp[layer].milestones[data].tooltip" :text="tmp[layer].milestones[data].tooltip"></tooltip>

		<span v-if="(tmp[layer].milestones[data].toggles)&&(hasMilestone(layer, data))" v-for="toggle in tmp[layer].milestones[data].toggles"><toggle :layer= "layer" :data= "toggle" v-bind:style="tmp[layer].componentStyles.toggle"></toggle>&nbsp;</span></td></tr>
		`
	})

	Vue.component('toggle', {
		props: ['layer', 'data'],
		template: `
		<button class="smallUpg can" v-bind:style="{'background-color': tmp[data[0]].color}" v-on:click="toggleAuto(data)">{{player[data[0]][data[1]]?"ON":"OFF"}}</button>
		`
	})

	Vue.component('prestige-button', {
		props: ['layer', 'data'],
		template: `
		<button v-if="(tmp[layer].type !== 'none')" v-bind:class="{ [layer]: true, reset: true, locked: !tmp[layer].canReset, can: tmp[layer].canReset}"
			v-bind:style="[tmp[layer].canReset ? {'background-color': tmp[layer].color} : {}, tmp[layer].componentStyles['prestige-button']]"
			v-patch-html="_s(prestigeButtonText(layer))" v-on:click="doReset(layer)">
		</button>
		`
	
	})

	// Displays the main resource for the layer
	// Only the number is styled (color + text-shadow); the unit word sits outside the <h2>.
	// If the layer defines resourceSingular, the word is pluralized, e.g. "1 prestige point" / "5 prestige points".
	Vue.component('main-display', {
		props: ['layer', 'data'],
		computed: {
			headHtml: {
				cache: false,
				get() {
					const layer = this.layer
					const t = tmp[layer]
					const points = player[layer].points
					const amount = this.data ? format(points, this.data) : formatWhole(points)
					let unit = t.resource
					if (t.resourceSingular) {
						unit = this.data
							? pluralize(points, t.resourceSingular, t.resource, true)
							: pluralizeWhole(points, t.resourceSingular, t.resource, true)
					}
					const prefix = points.lt('1e1000') ? 'You have ' : ''
					const eff = layers[layer].effectDescription
						? ', ' + this._s(run(layers[layer].effectDescription, layers[layer]))
						: ''
					return `${prefix}<h2 style="color:${t.color};text-shadow:0px 0px 10px ${t.color}">${amount}</h2> ${unit}${eff}`
				}
			}
		},
		template: `<div><span v-patch-html="headHtml"></span><br><br></div>`
	})

	// Displays the base resource for the layer, as well as the best and total values for the layer's currency, if tracked
	// Optional: layer.resourceSingular and layer.baseResourceSingular enable pluralization.
	Vue.component('resource-display', {
		props: ['layer'],
		computed: {
			resHtml: {
				cache: false,
				get() {
					const layer = this.layer
					const t = tmp[layer]
					let out = ''
					if (t.baseAmount) {
						const base = t.baseResourceSingular
							? pluralizeWhole(t.baseAmount, t.baseResourceSingular, t.baseResource)
							: formatWhole(t.baseAmount) + ' ' + t.baseResource
						out += `<br>You have ${base}`
					}
					if (t.passiveGeneration) {
						const rate = displayRate(t.resetGain.times(t.passiveGeneration))
						const gain = t.resourceSingular
							? pluralize(rate, t.resourceSingular, t.resource)
							: format(rate) + ' ' + t.resource
						out += `<br>You are gaining ${gain} per second`
					}
					out += '<br><br>'
					if (t.showBest) out += `Your best ${t.resource} is ${formatWhole(player[layer].best)}<br>`
					if (t.showTotal) {
						const total = player[layer].total
						const totalStr = t.resourceSingular
							? pluralizeWhole(total, t.resourceSingular, t.resource)
							: formatWhole(total) + ' ' + t.resource
						out += `You have made a total of ${totalStr}<br>`
					}
					return out
				}
			}
		},
		template: `<div style="margin-top: -13px" v-patch-html="resHtml"></div>`
	})

	Vue.component('buyables', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].buyables" class="upgTable">
			<respec-button v-if="tmp[layer].buyables.respec && !(tmp[layer].buyables.showRespec !== undefined && tmp[layer].buyables.showRespec == false)" :layer = "layer" v-bind:style="[{'margin-bottom': '12px'}, tmp[layer].componentStyles['respec-button']]"></respec-button>
			<div v-for="row in (data === undefined ? tmp[layer].buyables.rows : data)" class="upgRow">
				<div v-for="col in tmp[layer].buyables.cols"><div v-if="tmp[layer].buyables[row*10+col]!== undefined && tmp[layer].buyables[row*10+col].unlocked" class="upgAlign" v-bind:style="{'margin-left': '7px', 'margin-right': '7px',  'height': (data ? data : 'inherit'),}">
					<buyable :layer = "layer" :data = "row*10+col"></buyable>
				</div></div>
				<br>
			</div>
		</div>
	`
	})

		Vue.component('buyable-display', {
		props: ['layer', 'data'],
		computed: {
			text: {
				cache: false,
				get() {
					const btn = this.$el && this.$el.closest('button')
					if (btn && btn._offscreen && this._lastText !== undefined) return this._lastText
					const b = layers[this.layer].buyables[this.data]
					return this._s(run(b.display, b))
				}
			}
		},
		template: `<span v-bind:style="{'white-space': 'pre-line'}" v-patch-html="text"></span>`
	})

	Vue.component('buyable', {
		props: ['layer', 'data'],
		computed: {
			buyableState() {
				const { layer, data } = this
				const b = tmp[layer].buyables[data]
				const can = Boolean(b.canBuy)
				const locked = !can
				const bought = player[layer].buyables[data].gte(b.purchaseLimit)
				const color = can ? tmp[layer].color : ''
				const compStyle = tmp[layer].componentStyles.buyable
				const extraStyle = b.style
				const prev = this._buyableState
				if (prev && prev.can === can && prev.locked === locked && prev.bought === bought &&
					prev.color === color && prev.compStyle === compStyle && prev.extraStyle === extraStyle) {
					return prev
				}
				const btnClass = {
					buyable: true, tooltipBox: true,
					can, locked, bought
				}
				const btnStyle = [
					can ? { 'background-color': color } : {},
					compStyle,
					extraStyle
				]
				return (this._buyableState = { can, locked, bought, color, compStyle, extraStyle, btnClass, btnStyle })
			}
		},
		template: `
		<div v-if="tmp[layer].buyables && tmp[layer].buyables[data]!== undefined && tmp[layer].buyables[data].unlocked" style="display: grid">
			<button v-bind:class="buyableState.btnClass"
			v-bind:style="buyableState.btnStyle"
			v-on:click="if(!interval) buyBuyable(layer, data)" :id='"buyable-" + layer + "-" + data' @mousedown="start" @mouseenter="hovered = true" @mouseleave="hovered = false; stop()" @mouseup="stop" @touchstart="start" @touchend="stop" @touchcancel="stop">
				<span v-if= "tmp[layer].buyables[data].title"><h2 v-patch-html="_s(tmp[layer].buyables[data].title)"></h2><br></span>
				<buyable-display :layer="layer" :data="data"></buyable-display>
				<node-mark :layer='layer' :data='tmp[layer].buyables[data].marked'></node-mark>
				<tooltip v-if="hovered && tmp[layer].buyables[data].tooltip" :text="tmp[layer].buyables[data].tooltip"></tooltip>

			</button>
			<br v-if="(tmp[layer].buyables[data].sellOne !== undefined && !(tmp[layer].buyables[data].canSellOne !== undefined && tmp[layer].buyables[data].canSellOne == false)) || (tmp[layer].buyables[data].sellAll && !(tmp[layer].buyables[data].canSellAll !== undefined && tmp[layer].buyables[data].canSellAll == false))">
			<sell-one :layer="layer" :data="data" v-bind:style="tmp[layer].componentStyles['sell-one']" v-if="(tmp[layer].buyables[data].sellOne)&& !(tmp[layer].buyables[data].canSellOne !== undefined && tmp[layer].buyables[data].canSellOne == false)"></sell-one>
			<sell-all :layer="layer" :data="data" v-bind:style="tmp[layer].componentStyles['sell-all']" v-if="(tmp[layer].buyables[data].sellAll)&& !(tmp[layer].buyables[data].canSellAll !== undefined && tmp[layer].buyables[data].canSellAll == false)"></sell-all>
		</div>
		`,
		data() { return { interval: false, time: 0, hovered: false }},
		methods: {
			start() {
				if (!this.interval) {
					this.interval = setInterval((function() {
						if(this.time >= 5)
							buyBuyable(this.layer, this.data)
						this.time = this.time+1
					}).bind(this), 50)}
			},
			stop() {
				clearInterval(this.interval)
				this.interval = false
			  	this.time = 0
			}
		},
	})

	Vue.component('respec-button', {
		props: ['layer', 'data'],
		template: `
			<div v-if="tmp[layer].buyables && tmp[layer].buyables.respec && !(tmp[layer].buyables.showRespec !== undefined && tmp[layer].buyables.showRespec == false)">
				<div class="tooltipBox respecCheckbox"><input type="checkbox" v-model="player[layer].noRespecConfirm" ><tooltip v-bind:text="'Disable respec confirmation'"></tooltip></div>
				<button v-on:click="respecBuyables(layer)" v-bind:class="{ longUpg: true, can: player[layer].unlocked, locked: !player[layer].unlocked }" style="margin-right: 18px">{{tmp[layer].buyables.respecText ? tmp[layer].buyables.respecText : "Respec"}}</button>
			</div>
			`
	})
	
	Vue.component('clickables', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].clickables" class="upgTable">
			<master-button v-if="tmp[layer].clickables.masterButtonPress && !(tmp[layer].clickables.showMasterButton !== undefined && tmp[layer].clickables.showMasterButton == false)" :layer = "layer" v-bind:style="[{'margin-bottom': '12px'}, tmp[layer].componentStyles['master-button']]"></master-button>
			<div v-for="row in (data === undefined ? tmp[layer].clickables.rows : data)" class="upgRow">
				<div v-for="col in tmp[layer].clickables.cols"><div v-if="tmp[layer].clickables[row*10+col]!== undefined && tmp[layer].clickables[row*10+col].unlocked" class="upgAlign" v-bind:style="{'margin-left': '7px', 'margin-right': '7px',  'height': (data ? data : 'inherit'),}">
					<clickable :layer = "layer" :data = "row*10+col" v-bind:style="tmp[layer].componentStyles.clickable"></clickable>
				</div></div>
				<br>
			</div>
		</div>
	`
	})

	// data = id of clickable
	Vue.component('clickable', {
		props: ['layer', 'data'],
		template: `
		<button 
			v-if="tmp[layer].clickables && tmp[layer].clickables[data]!== undefined && tmp[layer].clickables[data].unlocked" 
			v-bind:class="{ upg: true, tooltipBox: true, can: tmp[layer].clickables[data].canClick, locked: !tmp[layer].clickables[data].canClick}"
			v-bind:style="[tmp[layer].clickables[data].canClick ? {'background-color': tmp[layer].color} : {}, tmp[layer].clickables[data].style]"
			v-on:click="if(!interval) clickClickable(layer, data)" :id='"clickable-" + layer + "-" + data' @mousedown="start" @mouseenter="hovered = true" @mouseleave="hovered = false; stop()" @mouseup="stop" @touchstart="start" @touchend="stop" @touchcancel="stop">
			<span v-if= "tmp[layer].clickables[data].title"><h2 v-patch-html="_s(tmp[layer].clickables[data].title)"></h2><br></span>
			<span v-bind:style="{'white-space': 'pre-line'}" v-patch-html="_s(run(layers[layer].clickables[data].display, layers[layer].clickables[data]))"></span>
			<node-mark :layer='layer' :data='tmp[layer].clickables[data].marked'></node-mark>
			<tooltip v-if="hovered && tmp[layer].clickables[data].tooltip" :text="tmp[layer].clickables[data].tooltip"></tooltip>

		</button>
		`,
		data() { return { interval: false, time: 0, hovered: false }},
		methods: {
			start() {
				if (!this.interval && layers[this.layer].clickables[this.data].onHold) {
					this.interval = setInterval((function() {
						let c = layers[this.layer].clickables[this.data]
						if(this.time >= 5 && run(c.canClick, c)) {
							run(c.onHold, c)
						}	
						this.time = this.time+1
					}).bind(this), 50)}
			},
			stop() {
				clearInterval(this.interval)
				this.interval = false
			  	this.time = 0
			}
		},
	})

	Vue.component('master-button', {
		props: ['layer', 'data'],
		template: `
		<button v-if="tmp[layer].clickables && tmp[layer].clickables.masterButtonPress && !(tmp[layer].clickables.showMasterButton !== undefined && tmp[layer].clickables.showMasterButton == false)"
			v-on:click="run(tmp[layer].clickables.masterButtonPress, tmp[layer].clickables)" v-bind:class="{ longUpg: true, can: player[layer].unlocked, locked: !player[layer].unlocked }">{{tmp[layer].clickables.masterButtonText ? tmp[layer].clickables.masterButtonText : "Click me!"}}</button>
	`
	})


	// data = optionally, array of rows for the grid to show
	Vue.component('grid', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].grid" class="upgTable">
			<div v-for="row in (data === undefined ? tmp[layer].grid.rows : data)" class="upgRow">
				<div v-for="col in tmp[layer].grid.cols"><div v-if="run(layers[layer].grid.getUnlocked, layers[layer].grid, row*100+col)"
					class="upgAlign" v-bind:style="{'margin': '1px',  'height': 'inherit',}">
					<gridable :layer = "layer" :data = "row*100+col" v-bind:style="tmp[layer].componentStyles.gridable"></gridable>
				</div></div>
				<br>
			</div>
		</div>
	`
	})

	Vue.component('gridable', {
		props: ['layer', 'data'],
		template: `
		<button 
		v-if="tmp[layer].grid && player[layer].grid[data]!== undefined && run(layers[layer].grid.getUnlocked, layers[layer].grid, data)" 
		v-bind:class="{ tile: true, can: canClick, locked: !canClick, tooltipBox: true,}"
		v-bind:style="[canClick ? {'background-color': tmp[layer].color} : {}, gridRun(layer, 'getStyle', player[this.layer].grid[this.data], this.data)]"
		v-on:click="clickGrid(layer, data)"  @mousedown="start" @mouseleave="stop" @mouseup="stop" @touchstart="start" @touchend="stop" @touchcancel="stop">
			<span v-if= "layers[layer].grid.getTitle"><h3 v-patch-html="_s(gridRun(this.layer, 'getTitle', player[this.layer].grid[this.data], this.data))"></h3><br></span>
			<span v-bind:style="{'white-space': 'pre-line'}" v-patch-html="_s(gridRun(this.layer, 'getDisplay', player[this.layer].grid[this.data], this.data))"></span>
			<tooltip v-if="layers[layer].grid.getTooltip" :text="gridRun(this.layer, 'getTooltip', player[this.layer].grid[this.data], this.data)"></tooltip>

		</button>
		`,
		data() { return { interval: false, time: 0,}},
		computed: {
			canClick() {
				return gridRun(this.layer, 'getCanClick', player[this.layer].grid[this.data], this.data)}
		},
		methods: {
			start() {
				if (!this.interval && layers[this.layer].grid.onHold) {
					this.interval = setInterval((function() {
						if(this.time >= 5 && gridRun(this.layer, 'getCanClick', player[this.layer].grid[this.data], this.data)) {
							gridRun(this.layer, 'onHold', player[this.layer].grid[this.data], this.data)						}	
						this.time = this.time+1
					}).bind(this), 50)}
			},
			stop() {
				clearInterval(this.interval)
				this.interval = false
			  	this.time = 0
			}
		},
	})

	// data = id of microtab family
	Vue.component('microtabs', {
		props: ['layer', 'data'],
		computed: {
			currentTab() {return player.subtabs[layer][data]}
		},
		template: `
		<div v-if="tmp[layer].microtabs" :style="{'border-style': 'solid'}">
			<div class="upgTable instant">
				<tab-buttons :layer="layer" :data="tmp[layer].microtabs[data]" :name="data" v-bind:style="tmp[layer].componentStyles['tab-buttons']"></tab-buttons>
			</div>
			<layer-tab v-if="tmp[layer].microtabs[data][player.subtabs[layer][data]].embedLayer" :layer="tmp[layer].microtabs[data][player.subtabs[layer][data]].embedLayer" :embedded="true"></layer-tab>

			<column v-else v-bind:style="tmp[layer].microtabs[data][player.subtabs[layer][data]].style" :layer="layer" :data="tmp[layer].microtabs[data][player.subtabs[layer][data]].content"></column>
		</div>
		`
	})


	// data = id of the bar
	Vue.component('bar', {
		props: ['layer', 'data'],
		computed: {
			style() {return constructBarStyle(this.layer, this.data)}
		},
		template: `
		<div v-if="tmp[layer].bars && tmp[layer].bars[data].unlocked" v-bind:style="{'position': 'relative'}"><div v-bind:style="[tmp[layer].bars[data].style, style.dims, {'display': 'table'}]">
			<div class = "overlayTextContainer barBorder" v-bind:style="[tmp[layer].bars[data].borderStyle, style.dims]">
				<span class = "overlayText" v-bind:style="[tmp[layer].bars[data].style, tmp[layer].bars[data].textStyle]" v-patch-html="_s(run(layers[layer].bars[data].display, layers[layer].bars[data]))"></span>
			</div>
			<div class ="barBG barBorder" v-bind:style="[tmp[layer].bars[data].style, tmp[layer].bars[data].baseStyle, tmp[layer].bars[data].borderStyle,  style.dims]">
				<div class ="fill" v-bind:style="[tmp[layer].bars[data].style, tmp[layer].bars[data].fillStyle, style.fillDims]"></div>
			</div>
		</div></div>
		`
	})


	Vue.component('achievements', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].achievements" class="upgTable">
			<div v-for="row in (data === undefined ? tmp[layer].achievements.rows : data)" class="upgRow">
				<div v-for="col in tmp[layer].achievements.cols"><div v-if="tmp[layer].achievements[row*10+col]!== undefined && tmp[layer].achievements[row*10+col].unlocked" class="upgAlign">
					<achievement :layer = "layer" :data = "row*10+col" v-bind:style="tmp[layer].componentStyles.achievement"></achievement>
				</div></div>
			</div>
			<br>
		</div>
		`
	})

	// data = id
	Vue.component('achievement', {
		props: ['layer', 'data'],
		template: `
		<div v-if="tmp[layer].achievements && tmp[layer].achievements[data]!== undefined && tmp[layer].achievements[data].unlocked" v-bind:class="{ [layer]: true, achievement: true, tooltipBox:true, locked: !hasAchievement(layer, data), bought: hasAchievement(layer, data)}"
			v-bind:style="achievementStyle(layer, data)">
			<tooltip :text="
			(tmp[layer].achievements[data].tooltip == '') ? false : hasAchievement(layer, data) ? (tmp[layer].achievements[data].doneTooltip ? tmp[layer].achievements[data].doneTooltip : (tmp[layer].achievements[data].tooltip ? tmp[layer].achievements[data].tooltip : 'You did it!'))
			: (tmp[layer].achievements[data].goalTooltip ? tmp[layer].achievements[data].goalTooltip : (tmp[layer].achievements[data].tooltip ? tmp[layer].achievements[data].tooltip : 'LOCKED'))
		"></tooltip>
			<span v-if= "tmp[layer].achievements[data].name"><br><h3 v-bind:style="tmp[layer].achievements[data].textStyle" v-patch-html="_s(tmp[layer].achievements[data].name)"></h3><br></span>
		</div>
		`
	})

	// Data is an array with the structure of the tree
	Vue.component('tree', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `<div>
		<span class="upgRow" v-for="(row, r) in data"><table>
			<span v-for="(node, id) in row" style = "{width: 0px}">
				<tree-node :layer='node' :prev='layer' :abb='tmp[node].symbol' :key="key + '-' + r + '-' + id"></tree-node>
			</span>
			<tr><table><button class="treeNode hidden"></button></table></tr>
		</span></div>

	`
	})

	// Data is an array with the structure of the tree
	Vue.component('upgrade-tree', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `<thing-tree :layer="layer" :data = "data" :type = "'upgrade'"></thing-tree>`
	})

	// Data is an array with the structure of the tree
	Vue.component('buyable-tree', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `<thing-tree :layer="layer" :data = "data" :type = "'buyable'"></thing-tree>`
	})

	// Data is an array with the structure of the tree
	Vue.component('clickable-tree', {
		props: ['layer', 'data'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `<thing-tree :layer="layer" :data = "data" :type = "'clickable'"></thing-tree>`
	})

	Vue.component('thing-tree', {
		props: ['layer', 'data', 'type'],
		computed: {
			key() {return this.$vnode.key}
		},
		template: `<div>
		<span class="upgRow" v-for="(row, r) in data"><table>
			<span v-for="id in row" style = "{width: 0px; height: 0px;}" v-if="tmp[layer][type+'s'][id]!== undefined && tmp[layer][type+'s'][id].unlocked" class="upgAlign">
				<div v-bind:is="type" :layer = "layer" :data = "id" v-bind:style="tmp[layer].componentStyles[type]" class = "treeThing"></div>
			</span>
			<tr><table><button class="treeNode hidden"></button></table></tr>
		</span></div>
	`
	})


	// Updates the value in player[layer][data]
	Vue.component('text-input', {
		props: ['layer', 'data'],
		template: `
			<input v-if="layer === 'stat' && (data === 'customName' || data === 'customHeightCm')"
				class="instant" :id="'input-stat-' + data" v-model="player[layer][data]"
				:inputmode="data === 'customHeightCm' ? 'decimal' : 'text'" maxlength="60"
				v-on:focus="focused(true)" v-on:blur="focused(false)">
			<input v-else class="instant" :id="'input-' + layer + '-' + data" :value="player[layer][data].toString()" v-on:focus="focused(true)" v-on:blur="focused(false)"
			v-on:change="player[layer][data] = toValue(document.getElementById('input-' + layer + '-' + data).value, player[layer][data])">
		`
	})

	// Updates the value in player[layer][data][0]
	Vue.component('slider', {
		props: ['layer', 'data'],
		template: `
			<div class="tooltipBox">
			<tooltip :text="player[layer][data[0]]"></tooltip><input type="range" v-model="player[layer][data[0]]" :min="data[1]" :max="data[2]"></div>
		`
	})

	// Updates the value in player[layer][data[0]], options are an array in data[1]
	Vue.component('drop-down', {
		props: ['layer', 'data'],
		template: `
			<label v-if="data[2]" class="grouped-dropdown">
				<span>{{data[2]}}</span>
				<select v-model="player[layer][data[0]]">
					<optgroup v-for="group in data[1]" :key="group.label" :label="group.label">
						<option v-for="item in group.options" :key="item.value" :value="item.value">{{item.label}}</option>
					</optgroup>
				</select>
			</label>
			<select v-else v-model="player[layer][data[0]]">
				<option v-for="item in data[1]" v-bind:value="item">{{item}}</option>
			</select>
		`
	})
	// These are for buyables, data is the id of the corresponding buyable
	Vue.component('sell-one', {
		props: ['layer', 'data'],
		template: `
			<button v-if="tmp[layer].buyables && tmp[layer].buyables[data].sellOne && !(tmp[layer].buyables[data].canSellOne !== undefined && tmp[layer].buyables[data].canSellOne == false)" v-on:click="run(tmp[layer].buyables[data].sellOne, tmp[layer].buyables[data])"
				v-bind:class="{ longUpg: true, can: player[layer].unlocked, locked: !player[layer].unlocked }">{{tmp[layer].buyables.sellOneText ? tmp[layer].buyables.sellOneText : "Sell One"}}</button>
	`
	})
	Vue.component('sell-all', {
		props: ['layer', 'data'],
		template: `
			<button v-if="tmp[layer].buyables && tmp[layer].buyables[data].sellAll && !(tmp[layer].buyables[data].canSellAll !== undefined && tmp[layer].buyables[data].canSellAll == false)" v-on:click="run(tmp[layer].buyables[data].sellAll, tmp[layer].buyables[data])"
				v-bind:class="{ longUpg: true, can: player[layer].unlocked, locked: !player[layer].unlocked }">{{tmp[layer].buyables.sellAllText ? tmp[layer].buyables.sellAllText : "Sell All"}}</button>
	`
	})

	// SYSTEM COMPONENTS
	Vue.component('node-mark', systemComponents['node-mark'])
	Vue.component('tab-buttons', systemComponents['tab-buttons'])
	Vue.component('tree-node', systemComponents['tree-node'])
	Vue.component('layer-tab', systemComponents['layer-tab'])
	Vue.component('overlay-head', systemComponents['overlay-head'])
	Vue.component('info-tab', systemComponents['info-tab'])
	Vue.component('options-tab', systemComponents['options-tab'])
	Vue.component('tooltip', systemComponents['tooltip'])
	Vue.component('particle', systemComponents['particle'])
	Vue.component('bg', systemComponents['bg'])


	app = new Vue({
		el: "#app",
		data: {
			player,
			tmp,
			options,
			Decimal,
			format,
			formatWhole,
			formatTime,
			formatSmall,
			pluralize,
			pluralizeWhole,
			focused,
			getThemeName,
			layerunlocked,
			doReset,
			buyUpg,
			buyUpgrade,
			startChallenge,
			milestoneShown,
			keepGoing,
			hasUpgrade,
			hasMilestone,
			hasAchievement,
			hasChallenge,
			maxedChallenge,
			getBuyableAmount,
			getClickableState,
			inChallenge,
			canAffordUpgrade,
			canBuyBuyable,
			canCompleteChallenge,
			subtabShouldNotify,
			subtabResetNotify,
			challengeStyle,
			challengeButtonText,
			constructBarStyle,
			constructParticleStyle,
			VERSION,
			LAYERS,
			hotkeys,
			activePopups,
			particles,
			mouseX,
			mouseY,
			shiftDown,
			ctrlDown,
			run,
			gridRun,
		},
	})
}
