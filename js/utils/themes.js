// ************ Themes ************
var themes = ["plague", "default", "aqua"]

var colors = {
	plague: {
		1: "#ff4d4d",
		2: "#b83232",
		3: "#6e1c1c",
		color: "#f2e6e6",
		points: "#ffffff",
		locked: "#8c3b3b",
		background: "#140609",
		background_tooltip: "rgba(28, 5, 8, 0.85)",
	},
	default: {
		1: "#ffffff",//Branch color 1
		2: "#bfbfbf",//Branch color 2
		3: "#7f7f7f",//Branch color 3
		color: "#dfdfdf",
		points: "#ffffff",
		locked: "#bf8f8f",
		background: "#0f0f0f",
		background_tooltip: "rgba(0, 0, 0, 0.75)",
	},
	aqua: {
		1: "#bfdfff",
		2: "#8fa7bf",
		3: "#5f6f7f",
		color: "#bfdfff",
		points: "#dfefff",
		locked: "#c4a7b3",
		background: "#001f3f",
		background_tooltip: "rgba(0, 15, 31, 0.75)",
	},
}
function changeTheme() {

	const theme = getThemeName();
	// The worker's document shim provides style but no dataset.
	if (document.body.dataset) document.body.dataset.theme = theme;
	colors_theme = colors[theme];
	document.body.style.setProperty('--background', colors_theme["background"]);
	document.body.style.setProperty('--background_tooltip', colors_theme["background_tooltip"]);
	document.body.style.setProperty('--color', colors_theme["color"]);
	document.body.style.setProperty('--points', colors_theme["points"]);
	document.body.style.setProperty("--locked", colors_theme["locked"]);
}
function getThemeName() {
	return options.theme || "plague";
}

function switchTheme() {
	const index = themes.indexOf(getThemeName());
	options.theme = themes[(index + 1) % themes.length];
	changeTheme();
	resizeCanvas();
}
