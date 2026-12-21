var canvas;
var ctx;
let treeBranchCache = null
let treeBranchKey = null
let observedTreeTab = null

window.addEventListener("resize", (_=>resizeCanvas()));

function retrieveCanvasData() {
	let treeCanv = document.getElementById("treeCanvas")
	let treeTab = document.getElementById("treeTab")
	if (treeCanv===undefined||treeCanv===null) return false;
	if (treeTab !== observedTreeTab) {
		observedTreeTab?.removeEventListener("scroll", handleTreeScroll)
		observedTreeTab = treeTab
		if (treeTab) {
			// Replace the inline resizeCanvas handler to avoid duplicate redraws.
			treeTab.onscroll = null
			treeTab.addEventListener("scroll", handleTreeScroll, { passive: true })
		}
	}
	canvas = treeCanv;
	ctx = canvas.getContext("2d");
	return true;
}

function handleTreeScroll() {
	treeBranchCache = null
	resizeCanvas()
}

var _lastCanvasW = 0, _lastCanvasH = 0;
let treeResizeFrame = null
function resizeCanvas() {
if (!retrieveCanvasData()) return
const w = window.innerWidth, h = window.innerHeight;
const resized = w !== _lastCanvasW || h !== _lastCanvasH
if (resized) {
	treeBranchCache = null
	// Measure again after Vue applies the responsive layout.
	if (treeResizeFrame === null) {
		treeResizeFrame = requestAnimationFrame(() => {
			treeResizeFrame = null
			treeBranchCache = null
			drawTree()
		})
	}
}
if (resized || canvas.width !== w || canvas.height !== h) {
canvas.width = w;
canvas.height = h;
_lastCanvasW = w;
_lastCanvasH = h;
}
drawTree();
}


var colors_theme
const treeReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")
let treePulseFrame = null
let lastPulseStamp = 0

function redrawTreePulse(stamp) {
	const period = Math.max(1000 / getUpdateRate(), 1000 / 30)
	const elapsed = stamp - lastPulseStamp
	if (elapsed < period - 1) {
		treePulseFrame = requestAnimationFrame(redrawTreePulse)
		return
	}
	// Retain fractional frame time on displays faster than the selected rate.
	lastPulseStamp = stamp - (elapsed < period ? 0 : elapsed % period)
	treePulseFrame = null
	drawTree()
}

function drawTree() {
if (!retrieveCanvasData()) return;
ctx.clearRect(0, 0, canvas.width, canvas.height);
const treeMounted = Boolean(observedTreeTab && observedTreeTab.isConnected && observedTreeTab.offsetParent !== null && observedTreeTab.clientWidth > 0)
const showTree = treeMounted && (player.navTab === "tree-tab" || player.tab === "tree-tab" || Boolean(tmp.other?.splitScreen))
const theme = getThemeName()
const pulse = showTree && theme === "plague" && !treeReducedMotion?.matches
	? (performance.now() * 0.0006) % 1 : -1
// Scroll and resize redraws share the same pending animation frame.
if (pulse >= 0) {
	if (treePulseFrame === null) treePulseFrame = requestAnimationFrame(redrawTreePulse)
} else if (treePulseFrame !== null) {
	cancelAnimationFrame(treePulseFrame)
	treePulseFrame = null
}
const key = player.tab + "|" + player.navTab + "|" + treeMounted + "|" + showTree + "|" + Boolean(options.forceOneTab) + "|" + theme
if (treeBranchCache === null || key !== treeBranchKey) {
	treeBranchCache = resolveTreeBranches(showTree)
	treeBranchKey = key
}
for (const branch of treeBranchCache) drawTreeBranch(branch)
if (pulse >= 0) {
	drawTreePulsePass(pulse, 9, "rgba(255, 20, 50, 0.32)")
	drawTreePulsePass(pulse, 5, "#dc112d")
	drawTreePulsePass(pulse, 3, "#fff")
}
}

function resolveTreeBranches(showTree) {
	const branches = []
	for (const layer in layers) {
		const data = tmp[layer]
		if (showTree && data.layerShown == true && data.branches) {
			for (const branch in data.branches) {
				cacheTreeBranch(branches, layer, data.branches[branch])
			}
		}
		if (layer === player.tab || layer === player.navTab) {
			cacheComponentBranches(branches, data.upgrades, "upgrade-" + layer + "-")
			cacheComponentBranches(branches, data.buyables, "buyable-" + layer + "-")
			cacheComponentBranches(branches, data.clickables, "clickable-" + layer + "-")
		}
	}
	return branches
}

function cacheComponentBranches(branches, data, prefix) {
	for (const id in data) {
		for (const branch in data[id].branches) {
			cacheTreeBranch(branches, id, data[id].branches[branch], prefix)
		}
	}
}

function cacheTreeBranch(branches, num1, data, prefix) { // taken from Antimatter Dimensions & adjusted slightly
	let num2 = data
	let color_id = 1
	let width = 15
	if (Array.isArray(data)){
		num2 = data[0]
		color_id = data[1]
		width = data[2] || width
	}

	if(typeof(color_id) == "number")
		color_id = colors_theme[color_id]
	if (prefix) {
		num1 = prefix + num1
		num2 = prefix + num2
	}
	const source = document.getElementById(num1)
	const target = document.getElementById(num2)
	if (!source || !target) return

	const start = source.getBoundingClientRect()
	const end = target.getBoundingClientRect()
	if (start.width === 0 || start.height === 0 || end.width === 0 || end.height === 0) return
    let x1 = start.left + (start.width / 2) + document.body.scrollLeft;
    let y1 = start.top + (start.height / 2) + document.body.scrollTop;
    let x2 = end.left + (end.width / 2) + document.body.scrollLeft;
    let y2 = end.top + (end.height / 2) + document.body.scrollTop;
	// Only unlocked layer links transmit pulses. Component links stay static.
	const active = !prefix && !source.classList.contains("locked") && !target.classList.contains("locked")
	branches.push({ x1, y1, x2, y2, color: color_id, width, active })
}

function drawTreeBranch({ x1, y1, x2, y2, color, width }) {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.strokeStyle = color
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

}

function drawTreePulsePass(pulse, radius, color) {
	ctx.fillStyle = color
	ctx.beginPath()
	for (const { x1, y1, x2, y2, active } of treeBranchCache) {
		if (!active) continue
		const x = x1 + (x2 - x1) * pulse
		const y = y1 + (y2 - y1) * pulse
		ctx.moveTo(x + radius, y)
		ctx.arc(x, y, radius, 0, Math.PI * 2)
	}
	ctx.fill()
}
