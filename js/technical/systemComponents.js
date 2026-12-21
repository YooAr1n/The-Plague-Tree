// Off-screen pause for the "infecter" gradient animation (.treeNode.in.can, .in.reset.can, .upg.in.can, .buyable.in.can in css/general-style.css).
// One shared IntersectionObserver marks every .in element data-vis="1"/"0" (visible within 64px / not visible); the CSS pauses the
// animation only for "0". Fail-open: an element not yet observed (or no IntersectionObserver) simply keeps animating as before.
// Vue never touches this attribute, and nothing here reads layout, so it adds no forced reflow.
(function () {
	if (typeof IntersectionObserver === "undefined" || typeof document === "undefined") return
	const watched = new WeakSet()
	const io = new IntersectionObserver(function (entries) {
		for (let i = 0; i < entries.length; i++) {
			const el = entries[i].target
			const vis = entries[i].isIntersecting
			el._offscreen = !vis
			const v = vis ? "1" : "0"
			if (el.getAttribute("data-vis") !== v) el.setAttribute("data-vis", v)
		}
	}, { rootMargin: "120px" })
	const live = document.querySelectorAll ? null : document.getElementsByClassName("in")
	setInterval(function () {
		if (document.hidden) return
		const els = document.querySelectorAll(".in, .upg, .buyable, .challenge")
		for (let i = 0; i < els.length; i++) {
			const el = els[i]
			if (!watched.has(el)) { watched.add(el); io.observe(el) }
		}
	}, 300)
})()

var systemComponents = {
	'tab-buttons': {
		props: ['layer', 'data', 'name'],
		template: `
			<div class="upgRow">
				<div v-for="tab in Object.keys(data)">
					<button v-if="data[tab].unlocked == undefined || data[tab].unlocked" v-bind:class="{tabButton: true, notify: subtabShouldNotify(layer, name, tab), resetNotify: subtabResetNotify(layer, name, tab)}"
					v-bind:style="[{'border-color': tmp[layer].color}, (subtabShouldNotify(layer, name, tab) ? {'box-shadow': 'var(--hqProperty2a), 0 0 20px '  + (data[tab].glowColor || defaultGlow)} : {}), tmp[layer].componentStyles['tab-button'], data[tab].buttonStyle]"
						v-on:click="function(){player.subtabs[layer][name] = tab; updateTabFormats(); needCanvasUpdate = true;}">{{tab}}</button>
				</div>
			</div>
		`
	},

	'tree-node': {
		props: ['layer', 'abb', 'size', 'prev'],
		// The tooltip text and the node style read values that change almost every tick (points, base amount, ...).
		// Vue 2 re-runs a whole render when ANY dependency changes, even if the resulting text/style is identical, so they
		// are evaluated in watchers instead and only written to data (which the render reads) when the result really
		// differs. Same values at the same moment (watchers run before the render in the same flush); classes, clicks,
		// canReset and notify stay live in the template.
				data() { return { tip: "", nodeStyle: [], hovered: false } },
		created() {
			this.tip = this.tipText()
			this.nodeStyle = constructNodeStyle(this.layer)
			this.$watch(this.tipText, (v) => { this.tip = v })
			this.$watch(() => constructNodeStyle(this.layer), (v) => { if (!sameTempValue(this.nodeStyle, v)) this.nodeStyle = v })
		},
		methods: {
			// Skip formatting for hidden, disabled and unrequested tooltips.
			tipText() {
				const layer = this.layer
				if (!nodeShown(layer) || !(tmp[layer].tooltip != '') || (!this.hovered && !player[layer].forceTooltip)) return ""
				const t = tmp[layer]
				if (!t.isLayer) return (t.canClick ? t.tooltip : t.tooltipLocked) || 'I am a button!'
				if (player[layer].unlocked) {
					return t.tooltip || pluralizeWhole(player[layer].points, t.resourceSingular || t.resource, t.resource)
				}
				if (t.tooltipLocked) return t.tooltipLocked
				const singular = t.baseResourceSingular || t.baseResource
				return 'Reach ' + pluralizeWhole(t.requires, singular, t.baseResource) +
					' to unlock (You have ' + pluralizeWhole(t.baseAmount, singular, t.baseResource) + ')'
			},
		},
		template: `
		<button v-if="nodeShown(layer)"
			v-bind:id="layer"
			v-on:mouseenter="hovered = true"
			v-on:mouseleave="hovered = false"
			v-on:focusin="hovered = true"
			v-on:focusout="hovered = false"
			v-on:click="function() {
				if (shiftDown && options.forceTooltips) player[layer].forceTooltip = !player[layer].forceTooltip
				else if(tmp[layer].isLayer) {
					if (tmp[layer].leftTab) {
						showNavTab(layer, prev)
						showTab('none')
					}
					else
						showTab(layer, prev)
				}
				else {run(layers[layer].onClick, layers[layer])}
			}"


			v-bind:class="{
				treeNode: tmp[layer].isLayer,
				treeButton: !tmp[layer].isLayer,
				smallNode: size == 'small',
				[layer]: true,
				tooltipBox: true,
				forceTooltip: player[layer].forceTooltip,
				ghost: tmp[layer].layerShown == 'ghost',
				hidden: !tmp[layer].layerShown,
				locked: tmp[layer].isLayer ? !(player[layer].unlocked || tmp[layer].canReset) : !(tmp[layer].canClick),
				notify: tmp[layer].notify && player[layer].unlocked,
				resetNotify: tmp[layer].prestigeNotify,
				can: ((player[layer].unlocked || tmp[layer].canReset) && tmp[layer].isLayer) || (!tmp[layer].isLayer && tmp[layer].canClick),
				front: !tmp.scrolled,
			}"
			v-bind:style="nodeStyle">
			<span class="nodeLabel" v-patch-html="_s((abb !== '' && tmp[layer].image === undefined) ? abb : '&nbsp;')"></span>
			<tooltip
      v-if="tmp[layer].tooltip != '' && (hovered || player[layer].forceTooltip)"
			:text="tip"></tooltip>
			<node-mark :layer='layer' :data='tmp[layer].marked'></node-mark></span>
		</button>
		`
	},

	
	'layer-tab': {
		props: ['layer', 'back', 'spacing', 'embedded'],
		template: `<div v-bind:style="[tmp[layer].style ? tmp[layer].style : {}, (tmp[layer].tabFormat && !Array.isArray(tmp[layer].tabFormat)) ? tmp[layer].tabFormat[player.subtabs[layer].mainTabs].style : {}]" class="noBackground">
		<div v-if="back"><button v-bind:class="back == 'big' ? 'other-back' : 'back'" v-on:click="goBack(layer)">←</button></div>
		<div v-if="!tmp[layer].tabFormat">
			<div v-if="spacing" v-bind:style="{'height': spacing}" :key="this.$vnode.key + '-spacing'"></div>
			<infobox v-if="tmp[layer].infoboxes" :layer="layer" :data="Object.keys(tmp[layer].infoboxes)[0]":key="this.$vnode.key + '-info'"></infobox>
			<main-display v-bind:style="tmp[layer].componentStyles['main-display']" :layer="layer"></main-display>
			<div v-if="tmp[layer].type !== 'none'">
				<prestige-button v-bind:style="tmp[layer].componentStyles['prestige-button']" :layer="layer"></prestige-button>
			</div>
			<resource-display v-bind:style="tmp[layer].componentStyles['resource-display']" :layer="layer"></resource-display>
			<milestones v-bind:style="tmp[layer].componentStyles.milestones" :layer="layer"></milestones>
			<div v-if="Array.isArray(tmp[layer].midsection)">
				<column :layer="layer" :data="tmp[layer].midsection" :key="this.$vnode.key + '-mid'"></column>
			</div>
			<clickables v-bind:style="tmp[layer].componentStyles['clickables']" :layer="layer"></clickables>
			<buyables v-bind:style="tmp[layer].componentStyles.buyables" :layer="layer"></buyables>
			<upgrades v-bind:style="tmp[layer].componentStyles['upgrades']" :layer="layer"></upgrades>
			<challenges v-bind:style="tmp[layer].componentStyles['challenges']" :layer="layer"></challenges>
			<achievements v-bind:style="tmp[layer].componentStyles.achievements" :layer="layer"></achievements>
			<br><br>
		</div>
		<div v-if="tmp[layer].tabFormat">
			<div v-if="Array.isArray(tmp[layer].tabFormat)"><div v-if="spacing" v-bind:style="{'height': spacing}"></div>
				<column :layer="layer" :data="tmp[layer].tabFormat" :key="this.$vnode.key + '-col'"></column>
			</div>
			<div v-else>
				<div class="upgTable" v-bind:style="{'padding-top': (embedded ? '0' : '25px'), 'margin-top': (embedded ? '-10px' : '0'), 'margin-bottom': '24px'}">
					<tab-buttons v-bind:style="tmp[layer].componentStyles['tab-buttons']" :layer="layer" :data="tmp[layer].tabFormat" :name="'mainTabs'"></tab-buttons>
				</div>
				<layer-tab v-if="tmp[layer].tabFormat[player.subtabs[layer].mainTabs].embedLayer" :layer="tmp[layer].tabFormat[player.subtabs[layer].mainTabs].embedLayer" :embedded="true" :key="this.$vnode.key + '-' + layer"></layer-tab>
				<column v-else :layer="layer" :data="tmp[layer].tabFormat[player.subtabs[layer].mainTabs].content" :key="this.$vnode.key + '-col'"></column>
			</div>
		</div></div>
			`
	},
'overlay-head': {
data() { return { snap: overlayHeadSnapshot() } },
methods: { toggleRateTime() { toggleOpt('gameTimeRates') } },
created() {
this.$watch(overlayHeadSnapshot, (next) => {
if (!overlayHeadSnapSame(this.snap, next)) this.snap = next
})
},
template: `
<div class="overlayThing" style="padding-bottom:7px; width: 90%; z-index: 1000; position: relative">
<button type="button" class="plague-speed-badge" @click.stop="toggleRateTime"
    :title="snap.gameTimeRates ? 'Switch rates and intervals to Real Time' : 'Switch rates and intervals to Game Time'">
    <span><span class="plague-speed-icon" aria-hidden="true">☣ </span>Game Speed: <strong>{{snap.speedText}}x</strong></span>
    <span v-if="snap.dev" class="plague-speed-dev">(Dev Speed: <strong>{{snap.devText}}x</strong>)</span>
    <span class="plague-speed-mode">Rates &amp; Intervals: {{snap.gameTimeRates ? "Game Time" : "Real Time"}}</span>
</button>
<span v-if="snap.hasOff" class="overlayThing">
<br>Offline Time: {{snap.offText}}<br>
</span>
<br>
<span v-if="snap.pointsSmall" class="overlayThing">You have </span>
<h2 class="overlayThing" id="points">{{snap.pointsText}}</h2>
<span v-if="snap.nameShown" class="overlayThing"> {{snap.pointsName}}</span>
<br>
<span v-if="snap.canGen" class="overlayThing">({{snap.rateText}}/sec)</span>
<div v-for="(thing, i) in snap.things" :key="(snap.hasOff ? 'offline-' : 'live-') + i" class="overlayThing"><span v-if="thing" v-patch-html="_s(thing)"></span></div>
</div>
`
},

    'info-tab': {
        template: `
        <div>
        <h2>{{modInfo.name}}</h2>
        <br>
        <h3>{{VERSION.withName}}</h3>
        <span v-if="modInfo.author">
            <br>
            Made by {{modInfo.author}}	
        </span>
        <br>
        The Modding Tree <a v-bind:href="'https://github.com/Acamaeda/The-Modding-Tree/blob/master/changelog.md'" target="_blank" class="link" v-bind:style = "{'font-size': '14px', 'display': 'inline'}" >{{TMT_VERSION.tmtNum}}</a> by Acamaeda and FlamemasterNXF
        <br>
        The Prestige Tree made by Jacorb and Aarex
		<br><br>
		<div class="link" onclick="showTab('changelog-tab')">Changelog</div><br>
        <span v-if="modInfo.discordLink"><a class="link" v-bind:href="modInfo.discordLink" target="_blank">{{modInfo.discordName}}</a><br></span>
        <a class="link" href="https://discord.gg/F3xveHV" target="_blank" v-bind:style="modInfo.discordLink ? {'font-size': '16px'} : {}">The Modding Tree Discord</a><br>
        <a class="link" href="http://discord.gg/wwQfgPa" target="_blank" v-bind:style="{'font-size': '16px'}">Main Prestige Tree server</a><br>
		<br><br>
        Time Played: {{ formatTime(player.timePlayed) }}<br><br>
        <h3>Hotkeys</h3><br>
        <span v-for="key in hotkeys" v-if="player[key.layer].unlocked && tmp[key.layer].hotkeys[key.id].unlocked"><br>{{key.description}}</span></div>
    `
    },

    'options-tab': {
        components: {
            'custom-notation-editor': {
                data() {
                    const saved = CustomNotation.read(options.customAlphabet)
                    return {
                        draft: this.toDraft(saved.config), transfer: '', message: '', readingFile: false,
                        tiers: [{ key: 'tier1', label: 'Tier 1 · Main', separator: 'separator1' },
                                { key: 'tier2', label: 'Tier 2 · Promoted', separator: 'separator2' }]
                    }
                },
                computed: {
                    checked() {
                        try {
                            const { tier1, tier2 } = this.draft
                            return CustomNotation.validate({ ...this.draft,
                                tier1: tier1.split('\n'), tier2: tier2.split('\n') })
                        } catch (error) { return { error: error.message } }
                    },
                    preview() {
                        const config = this.checked.config
                        if (!config) return []
                        return [
                            ['10¹²', '1e12'], ['10³⁹⁰', '1e390'],
                            ['Promoted', Decimal.fromComponents(1, 260, 1e10)],
                            ['Final marker', Decimal.fromComponents(1, 1e20, 1e10)],
                            ['10⁻¹⁵', '1e-15']
                        ].map(([label, value]) => [label, formatLetters(new Decimal(value), 2, config)])
                    }
                },
                methods: {
                    toDraft(config) {
                        return { ...config, tier1: config.tier1.join('\n'), tier2: config.tier2.join('\n') }
                    },
                    apply() {
                        if (this.checked.error) return
                        setCustomNotation(this.checked.config)
                        saveGame()
                        this.message = 'Applied.'
                    },
                    reset() {
                        this.draft = this.toDraft(CustomNotation.defaults.config)
                        this.message = 'Defaults loaded. Apply to save.'
                    },
                    async importFile(event) {
                        const input = event.target
                        const file = input.files[0]
                        if (!file) return
                        input.value = ''
                        if (file.size > CustomNotation.maxBytes) {
                            this.message = 'Choose a JSON file of at most 128 KiB.'
                            return
                        }
                        this.readingFile = true
                        try {
                            this.importPreset(await file.text())
                        } catch {
                            this.message = 'Could not read the file. Try selecting it again.'
                        } finally {
                            this.readingFile = false
                        }
                    },
                    importPreset(raw = this.transfer) {
                        try {
                            this.draft = this.toDraft(CustomNotation.parse(raw).config)
                            this.transfer = raw
                            this.message = 'Imported for preview. Apply to save.'
                        } catch (error) { this.message = error.message }
                    },
                    exportPreset() {
                        if (this.checked.error) return
                        this.transfer = CustomNotation.exportJSON(this.checked.config)
                        this.message = 'JSON selected. Copy it to share your alphabet.'
                        this.$nextTick(() => this.$refs.json.select())
                    }
                },
                template: `
                <fieldset class="custom-notation" :disabled="readingFile" @keydown.stop @input="message = ''">
                    <legend>Custom notation</legend>
                    <p>Enter 2–128 symbols per tier, one per line. Use letters, short words or emoji.
                       Each symbol can have up to 16 characters. Leave separators blank to join symbols.</p>
                    <div class="custom-tiers">
                        <div v-for="tier in tiers" :key="tier.key">
                            <label>{{ tier.label }}
                                <textarea v-model="draft[tier.key]" rows="5" maxlength="16384" spellcheck="false"></textarea>
                            </label>
                            <label>{{ tier.label }} separator
                                <input v-model="draft[tier.separator]" maxlength="128" placeholder="None" spellcheck="false">
                            </label>
                        </div>
                    </div>
                    <label>Tier 3 · Final marker
                        <input v-model="draft.tier3" maxlength="128" spellcheck="false">
                    </label>
                    <p v-if="checked.error" role="alert">{{ checked.error }}</p>
                    <table v-else aria-label="Custom notation preview">
                        <tr v-for="row in preview" :key="row[0]"><th scope="row">{{row[0]}}</th><td>{{row[1]}}</td></tr>
                    </table>
                    <button type="button" :disabled="!!checked.error" @click="apply">Apply and save</button>
                    <button type="button" @click="reset">Restore defaults</button>
                    <details>
                        <summary>Import or export notation</summary>
                        <input ref="presetFile" type="file" accept=".json,application/json" style="display:none" @change="importFile">
                        <button type="button" @click="$refs.presetFile.click()">Import file</button>
                        <label>Custom notation JSON
                            <textarea ref="json" v-model="transfer" rows="4" maxlength="131072" spellcheck="false"></textarea>
                        </label>
                        <button type="button" @click="importPreset()">Import for preview</button>
                        <button type="button" :disabled="!!checked.error" @click="exportPreset">Export draft</button>
                    </details>
                    <p role="status">{{message}}</p>
                </fieldset>`
            }
        },
        template: `
        <div>
        <table>
            <tr>
                <td><button class="opt" onclick="saveGame()">Save</button></td>
                <td><button class="opt" onclick="toggleOpt('autosave')">Autosave: {{ options.autosave?"ON":"OFF" }}</button></td>
                <td><button class="opt" onclick="hardReset()">HARD RESET</button></td>
            </tr>
            <tr>
                <td><button class="opt" onclick="exportSave()">Export to clipboard</button></td>
                <td><button class="opt" onclick="importSave()">Import</button></td>
                <td><button class="opt" onclick="toggleOpt('offlineProd')">Offline Prod: {{ options.offlineProd?"ON":"OFF" }}</button></td>
            </tr>
            <tr>
                <td><button class="opt" onclick="exportSaveFile()">Export File</button></td>
                <td><button class="opt" onclick="importSaveFile()">Import File</button></td>
            </tr>
            <tr>
                <td><button class="opt" onclick="switchTheme()">Theme: {{ getThemeName() }}</button></td>
                <td><button class="opt" onclick="adjustMSDisp()">Show Milestones: {{ MS_DISPLAYS[MS_SETTINGS.indexOf(options.msDisplay)]}}</button></td>
                <td><button class="opt" onclick="toggleOpt('hqTree')">High-Quality Tree: {{ options.hqTree?"ON":"OFF" }}</button></td>
            </tr>
            <tr>
                <td><button class="opt" onclick="toggleOpt('hideChallenges')">Completed Challenges: {{ options.hideChallenges?"HIDDEN":"SHOWN" }}</button></td>
                <td><button class="opt" onclick="toggleOpt('forceOneTab'); needsCanvasUpdate = true">Single-Tab Mode: {{ options.forceOneTab?"ALWAYS":"AUTO" }}</button></td>
				<td><button class="opt" onclick="toggleOpt('forceTooltips'); needsCanvasUpdate = true">Shift-Click to Toggle Tooltips: {{ options.forceTooltips?"ON":"OFF" }}</button></td>
				</tr> 
			<tr>
                <td><button class="opt" onclick="toggleOpt('hideMilestonePopups')">Show Milestone Popups: {{ formatOption(!options.hideMilestonePopups) }}</button></td>
                <td><button class="opt" onclick="toggleOpt('gameTimeRates')">Rates &amp; Intervals: {{ options.gameTimeRates ? "Game Time" : "Real Time" }}</button></td>
                <td><button class="opt" onclick="toggleOpt('autosavePopups')" :aria-pressed="String(options.autosavePopups)">Autosave Popups: {{ options.autosavePopups ? "ON" : "OFF" }}</button></td>
            </tr>
            <tr>
                <td><button class="opt" onclick="toggleOpt('sfxEnabled')">SFX: {{ formatOption(options.sfxEnabled !== false) }}</button></td>
                <td><button class="opt" onclick="toggleOpt('musicEnabled')">Music: {{ formatOption(options.musicEnabled) }}</button></td>
                <td><button class="opt" onclick="toggleOpt('audioVolume')">Volume: {{ Math.round((options.audioVolume ?? 0.4) * 100) }}%</button></td>
            </tr>
        </table>
        <br>
        <div>
            <label for="autosave-interval">Autosave interval: {{ options.autosaveInterval }} seconds</label><br>
            <input id="autosave-interval" type="range" min="5" max="300" step="1"
                v-bind:value="options.autosaveInterval"
                v-bind:aria-valuetext="options.autosaveInterval + ' seconds'"
                oninput="setAutosaveInterval(this.value)"
                style="width: 260px; margin-top: 6px;">
            <p>Autosave includes progress, options and your comparison reference.</p>
            Display Rate: {{ options.updateRate !== undefined ? options.updateRate : 60 }} FPS<br>
            <input type="range" min="10" max="60" step="1"
                v-bind:value="options.updateRate !== undefined ? options.updateRate : 60"
                oninput="setUpdateRate(this.value)"
                style="width: 260px; margin-top: 6px;">
            <br>
            <span style="font-size: 12px;">10–60 FPS · Calculations and automation stay at the same rate.</span>
        </div>
		<div style="margin-top: 14px;">
			Notation:
			<select style="font-size: 14px; padding: 4px; margin-left: 6px;"
				onchange="setNotation(this.value)">
				<option v-for="n in NOTATIONS" v-bind:value="n" v-bind:selected="n === (options.notation || 'Scientific')">{{ n }}</option>
			</select>
		</div>
        <custom-notation-editor v-if="options.notation === 'Custom'"></custom-notation-editor>
        </div>`
    },

    'back-button': {
        template: `
        <button v-bind:class="back" onclick="goBack()">←</button>
        `
    },


	'tooltip' : {
		props: ['text'],
		template: `<div class="tooltip" v-patch-html="_s(text)"></div>
		`
	},

	'node-mark': {
		props: {'layer': {}, data: {}, offset: {default: 0}, scale: {default: 1}},
		template: `<div v-if='data'>
			<div v-if='data === true' class='star' v-bind:style='{position: "absolute", left: (offset-10) + "px", top: (offset-10) + "px", transform: "scale( " + scale||1 + ", " + scale||1 + ")"}'></div>
			<img v-else class='mark' v-bind:style='{position: "absolute", left: (offset-22) + "px", top: (offset-15) + "px", transform: "scale( " + scale||1 + ", " + scale||1 + ")"}' v-bind:src="data"></div>
		</div>
		`
	},

	'particle': {
		props: ['data', 'index'],
		template: `<div><div class='particle instant' v-bind:style="[constructParticleStyle(data), data.style]" 
			v-on:click="run(data.onClick, data)"  v-on:mouseenter="run(data.onMouseEnter, data)" v-on:mouseleave="run(data.onMouseLeave, data)" ><span v-patch-html="_s(data.text)"></span>
		</div>
		<svg version="2" v-if="data.color">
		<mask v-bind:id="'pmask' + data.id">
        <image id="img" v-bind:href="data.image" x="0" y="0" :height="data.width" :width="data.height" />
    	</mask>
    	</svg>
		</div>
		`
	},

	'bg': {
		props: ['layer'],
		template: `<div class ="bg" v-bind:style="[tmp[layer].style ? tmp[layer].style : {}, (tmp[layer].tabFormat && !Array.isArray(tmp[layer].tabFormat)) ? tmp[layer].tabFormat[player.subtabs[layer].mainTabs].style : {}]"></div>
		`
	}

}
