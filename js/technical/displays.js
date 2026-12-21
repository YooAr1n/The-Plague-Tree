function prestigeButtonText(layer) {
	if (layers[layer].prestigeButtonText !== undefined)
		return run(layers[layer].prestigeButtonText(), layers[layer])
	const t = tmp[layer]
	const normal = t.type == "normal", isStatic = t.type == "static"
	const resetFor = t.resetDescription !== undefined ? t.resetDescription : "Reset for "
	let gainText
	if (normal || isStatic) {
		const sing = t.resourceSingular
		gainText = `<b>${formatWhole(t.resetGain)}</b> ${sing ? pluralizeWhole(t.resetGain, sing, t.resource, true) : t.resource}`
	} else checkUnusedPrestigeValue(t.resetGain, true)

	const lowPoints = normal && player[layer].points.lt(1e3)
	const showNext = normal && t.resetGain.lt(100) && lowPoints
	let nextAt
	if (showNext) {
		nextAt = `${t.roundUpCost ? formatWhole(t.nextAt) : format(t.nextAt)} ${prestigeBaseUnit(t)}`
	} else checkUnusedPrestigeValue(t.nextAt, t.roundUpCost)

	if (!isStatic) {
		checkUnusedPrestigeValue(t.baseAmount, true)
		checkUnusedPrestigeValue(t.nextAtDisp, t.roundUpCost)
		if (normal) return `${lowPoints ? resetFor : ""}+${gainText} ${showNext ? `<br><br>Next at ${nextAt}` : ""}`
	} else {
		const nextAtDisp = `${formatWhole(t.baseAmount)} / ${t.roundUpCost ? formatWhole(t.nextAtDisp) : format(t.nextAtDisp)} ${prestigeBaseUnit(t)}`
		return `${resetFor}+${gainText}<br><br>${player[layer].points.lt(30) ? (tmp[layer].baseAmount.gte(tmp[layer].nextAt) && (tmp[layer].canBuyMax !== undefined) && tmp[layer].canBuyMax ? "Next:" : "Req:") : ""} ${nextAtDisp}		
		`
	}
	if (t.type == "none") return ""
	return "You need prestige button text"
}

// Keep the original nextAt and resourceSingular inputs even for nextAtDisp.
function prestigeBaseUnit(t) {
	if (!t.baseResourceSingular) return t.baseResource
	return t.roundUpCost ? pluralizeWhole(t.nextAt, t.resourceSingular, t.baseResource, true)
		: pluralize(t.nextAt, t.resourceSingular, t.baseResource, true)
}

// Let the original formatter handle NaN reporting and non-Decimal conversion.
function checkUnusedPrestigeValue(value, whole) {
	if (value instanceof Decimal && !isNaN(value.sign) && !isNaN(value.layer) && !isNaN(value.mag)) return
	if (whole) formatWhole(value)
	else format(value)
}

function constructNodeStyle(layer){
	let style = []
	if ((tmp[layer].isLayer && layerunlocked(layer)) || (!tmp[layer].isLayer && tmp[layer].canClick))
		style.push({'background-color': tmp[layer].color})
	if (tmp[layer].image !== undefined)
		style.push({'background-image': 'url("' + tmp[layer].image + '")'})
	if(tmp[layer].notify && player[layer].unlocked)
		style.push({'box-shadow': 'var(--hqProperty2a), 0 0 20px ' + tmp[layer].trueGlowColor})
	style.push(tmp[layer].nodeStyle)
    return style
}


// Boostless and Logarithm cap earned points but remain replayable.
function challengePointsMaxed(layer, id) {
	return layer === "in" && (id == 11 || id == 12) &&
		player.in.challPoints?.[id - 11]?.gte(1e6) === true
}

function challengeStyle(layer, id) {
	if (player[layer].activeChallenge == id && canCompleteChallenge(layer, id)) return "canComplete"
	if (challengePointsMaxed(layer, id) || maxedChallenge(layer, id)) return "done"
	else if (hasChallenge(layer, id)) return "partial"
	return "locked"
}

function challengeButtonText(layer, id) {
	if (player[layer].activeChallenge == id) return canCompleteChallenge(layer, id) ? "Finish" : "Exit Early"
	return challengePointsMaxed(layer, id) || maxedChallenge(layer, id) ? "Completed" : "Start"

}

function achievementStyle(layer, id){
    const ach = tmp[layer].achievements[id]
    let style = []
    if (ach.image){ 
        style.push({'background-image': 'url("' + ach.image + '")'})
    } 
    style.push(ach.style)
    return style
}



function updateWidth() {
	let screenWidth = window.innerWidth
	let splitScreen = screenWidth >= 1024
	if (options.forceOneTab) splitScreen = false
	if (player.navTab == "none") splitScreen = true
	tmp.other.screenWidth = screenWidth
	tmp.other.screenHeight = window.innerHeight

	tmp.other.splitScreen = splitScreen
}

const _oompsHist = [] // rolling ~200ms ring buffer of { t, p } samples
function updateOomps(diff)
{
	if (player.points.lte(new Decimal(1e100)) || diff == 0) {
		tmp.other.oompsMag = 0
		_oompsHist.length = 0
		return
	}

	const now = performance.now()
	_oompsHist.push({ t: now, p: player.points })

	// Drop samples older than 200ms while keeping at least one baseline sample ~200ms back
	while (_oompsHist.length > 2 && now - _oompsHist[1].t >= 200) {
		_oompsHist.shift()
	}

	const oldest = _oompsHist[0]
	const elapsed = (now - oldest.t) / 1000
	if (elapsed <= 0) return

	var pp = new Decimal(player.points)
	var lp = oldest.p
	tmp.other.lastPoints = lp

	tmp.other.oompsMag = 0
	if (pp.gt(lp)) {
		if (pp.gte("10^^8")) {
			pp = pp.slog(1e10)
			lp = lp.slog(1e10)
			tmp.other.oomps = pp.sub(lp).div(elapsed)
			tmp.other.oompsMag = -1
		} else {
			while (pp.div(lp).log(10).div(elapsed).gte("100") && tmp.other.oompsMag <= 5 && lp.gt(0)) {
				pp = pp.log(10)
				lp = lp.log(10)
				tmp.other.oomps = pp.sub(lp).div(elapsed)
				tmp.other.oompsMag++
			}
		}
	}
}


function constructBarStyle(layer, id) {
	let bar = tmp[layer].bars[id]
	let style = {}

	let tempProgress
	if (bar.progress instanceof Decimal)
		tempProgress = (1 -Math.min(Math.max(bar.progress.toNumber(), 0), 1)) * 100
	else
		tempProgress = (1 -Math.min(Math.max(bar.progress, 0), 1)) * 100

	style.dims = {'width': bar.width + "px", 'height': bar.height + "px"}
	let dir = bar.direction
	style.fillDims = {'width': (bar.width + 0.5) + "px", 'height': (bar.height + 0.5)  + "px"}

	switch(bar.direction) {
		case UP:
			style.fillDims['clip-path'] = 'inset(' + tempProgress + '% 0% 0% 0%)'
			style.fillDims.width = bar.width + 1 + 'px'
			break;
		case DOWN:
			style.fillDims['clip-path'] = 'inset(0% 0% ' + tempProgress + '% 0%)'
			style.fillDims.width = bar.width + 1 + 'px'

			break;
		case RIGHT:
			style.fillDims['clip-path'] = 'inset(0% ' + tempProgress + '% 0% 0%)'
			break;
		case LEFT:
			style.fillDims['clip-path'] = 'inset(0% 0% 0% ' + tempProgress + '%)'
			break;
		case DEFAULT:
			style.fillDims['clip-path'] = 'inset(0% 50% 0% 0%)'
	}

	if (bar.instant) {
		style.fillDims['transition-duration'] = '0s'
	}
	return style
}

function constructTabFormat(layer, id, family){
	let tabTemp, tabLayer, tabFunc, location, key
	if (id === undefined){
		tabTemp = tmp[layer].tabFormat
		tabLayer = layers[layer].tabFormat
		tabFunc = funcs[layer].tabFormat
		location = tmp[layer]
		key = "tabFormat"
	}
	else if (family === undefined) {
		tabTemp = tmp[layer].tabFormat[id].content
		tabLayer = layers[layer].tabFormat[id].content
		tabFunc = funcs[layer].tabFormat[id].content
		location = tmp[layer].tabFormat[id]
		key = "content"

	}
	else {
		tabTemp = tmp[layer].microtabs[family][id].content
		tabLayer = layers[layer].microtabs[family][id].content
		tabFunc = funcs[layer].microtabs[family][id].content
		location = tmp[layer].microtabs[family][id]
		key = "tabFormat"

	}
	if (isFunction(tabLayer)) {
		return tabLayer.bind(location)()
	}
	updateTempData(tabLayer, tabTemp, tabFunc, {layer, id, family})
	return tabTemp
}

function updateTabFormats() {
	updateTabFormat(player.tab)
	updateTabFormat(player.navTab)
}

function updateTabFormat(layer) {
	if (layers[layer]?.tabFormat === undefined) return

	let tab = player.subtabs[layer]?.mainTabs
	if (isFunction(layers[layer].tabFormat)) {
		Vue.set(temp[layer], 'tabFormat', layers[layer].tabFormat())
	}
	else if (Array.isArray(layers[layer].tabFormat)) {
		Vue.set(temp[layer], 'tabFormat', constructTabFormat(layer))
	}
	else if (isPlainObject(layers[layer].tabFormat)) {
		if (layers[layer].tabFormat[tab].embedLayer === undefined)
		Vue.set(temp[layer].tabFormat[tab], 'content', constructTabFormat(layer, tab))
	}

	// Check for embedded layer
	if (isPlainObject(tmp[layer].tabFormat) && tmp[layer].tabFormat[tab].embedLayer !== undefined) { 
		updateTabFormat(tmp[layer].tabFormat[tab].embedLayer)
	}

	// Update microtabs
	for (family in layers[layer].microtabs) {
		tab = player.subtabs[layer][family]

		if (tmp[layer].microtabs[family][tab]) {

			if (tmp[layer].microtabs[family][tab].embedLayer)
				updateTabFormat(tmp[layer].microtabs[family][tab].embedLayer)
			else
				Vue.set(temp[layer].microtabs[family][tab], 'content', constructTabFormat(layer, tab, family))
		}
	}
}
