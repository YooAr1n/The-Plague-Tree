// ************ Save stuff ************
let getModID = () => modInfo.id ?? `${modInfo.name.replace(/\s+/g, '-')}-${modInfo.author.replace(/\s+/g, '-')}`;

function save(force, progressOnly = false) {
	let t = new Date().getTime()
	if (!(player === null)) player.lastSave = t
	NaNcheck(player)
	if (NaNalert && !force) return
	localStorage.setItem(getModID(), btoa(unescape(encodeURIComponent(JSON.stringify(player)))));
	if (!progressOnly) localStorage.setItem(getModID()+"_options", btoa(unescape(encodeURIComponent(JSON.stringify(options)))));
	return true
}

function saveFeedback(result) {
	if (result === "autosaved") {
		if (!options.autosavePopups) return
		result = "saved"
	}
	if (result === "saved") doPopup("none", "Progress and options saved.", "Game saved")
	else if (result === "copied") doPopup("none", "Save copied to clipboard.", "Export complete")
	else if (result === "downloaded") doPopup("none", "Save file download started.", "Save Exported")
	else if (result === "downloadFailed") doPopup("none", "Could not download the save file.", "Export failed")
	else if (result === "imported") doPopup("none", "Your save has been loaded.", "Import complete")
	else if (result === "importFailed") doPopup("none", "Check the save text and try again.", "Import failed")
	else if (result === "failed") doPopup("none", "Could not save progress and options. Check browser storage.", "Save failed")
}

function saveGame(automatic = false) {
	let saved
	try { saved = save() } catch { saved = false }
	saveFeedback(saved ? (automatic ? "autosaved" : "saved") : "failed")
}
function startPlayerBase() {
	return {
		tab: layoutInfo.startTab,
		navTab: (layoutInfo.showTree ? layoutInfo.startNavTab : "none"),
		time: Date.now(),
		notify: {},
		versionType: getModID(),
		version: VERSION.num,
		beta: VERSION.beta,
		timePlayed: 0,
		keepGoing: false,
		hasNaN: false,

		points: modInfo.initialStartPoints,
		subtabs: {},
		lastSafeTab: (readData(layoutInfo.showTree) ? "none" : layoutInfo.startTab)
	};
}
function getStartPlayer() {
	playerdata = startPlayerBase();

	if (addedPlayerData) {
		extradata = addedPlayerData();
		for (thing in extradata)
			playerdata[thing] = extradata[thing];
	}

	playerdata.infoboxes = {};
	for (layer in layers) {
		playerdata[layer] = getStartLayerData(layer);

		if (layers[layer].tabFormat && !Array.isArray(layers[layer].tabFormat)) {
			playerdata.subtabs[layer] = {};
			playerdata.subtabs[layer].mainTabs = Object.keys(layers[layer].tabFormat)[0];
		}
		if (layers[layer].microtabs) {
			if (playerdata.subtabs[layer] == undefined)
				playerdata.subtabs[layer] = {};
			for (item in layers[layer].microtabs)
				playerdata.subtabs[layer][item] = Object.keys(layers[layer].microtabs[item])[0];
		}
		if (layers[layer].infoboxes) {
			if (playerdata.infoboxes[layer] == undefined)
				playerdata.infoboxes[layer] = {};
			for (item in layers[layer].infoboxes)
				playerdata.infoboxes[layer][item] = false;
		}

	}
	return playerdata;
}
function getStartLayerData(layer) {
	layerdata = {};
	if (layers[layer].startData)
		layerdata = layers[layer].startData();

	if (layerdata.unlocked === undefined)
		layerdata.unlocked = true;
	if (layerdata.total === undefined)
		layerdata.total = decimalZero;
	if (layerdata.best === undefined)
		layerdata.best = decimalZero;
	if (layerdata.resetTime === undefined)
		layerdata.resetTime = 0;
	if (layerdata.forceTooltip === undefined)
		layerdata.forceTooltip = false;

	layerdata.buyables = getStartBuyables(layer);
	if (layerdata.noRespecConfirm === undefined) layerdata.noRespecConfirm = false
	if (layerdata.clickables == undefined)
		layerdata.clickables = getStartClickables(layer);
	layerdata.spentOnBuyables = decimalZero;
	layerdata.upgrades = [];
	layerdata.milestones = [];
	layerdata.lastMilestone = null;
	layerdata.achievements = [];
	layerdata.challenges = getStartChallenges(layer);
	layerdata.grid = getStartGrid(layer);
	layerdata.prevTab = ""

	return layerdata;
}
function getStartBuyables(layer) {
	let data = {};
	if (layers[layer].buyables) {
		for (id in layers[layer].buyables)
			if (isPlainObject(layers[layer].buyables[id]))
				data[id] = decimalZero;
	}
	return data;
}
function getStartClickables(layer) {
	let data = {};
	if (layers[layer].clickables) {
		for (id in layers[layer].clickables)
			if (isPlainObject(layers[layer].clickables[id]))
				data[id] = "";
	}
	return data;
}
function getStartChallenges(layer) {
	let data = {};
	if (layers[layer].challenges) {
		for (id in layers[layer].challenges)
			if (isPlainObject(layers[layer].challenges[id]))
				data[id] = 0;
	}
	return data;
}
function getStartGrid(layer) {
	let data = {};
	if (! layers[layer].grid) return data
	if (layers[layer].grid.maxRows === undefined) layers[layer].grid.maxRows=layers[layer].grid.rows
	if (layers[layer].grid.maxCols === undefined) layers[layer].grid.maxCols=layers[layer].grid.cols

	for (let y = 1; y <= layers[layer].grid.maxRows; y++) {
		for (let x = 1; x <= layers[layer].grid.maxCols; x++) {
			data[100*y + x] = layers[layer].grid.getStartData(100*y + x)
		}
	}
	return data;
}

function fixSave() {
	defaultData = getStartPlayer();
	// qc is absent from startData, including on reload of previously migrated saves.
	if (player.in?.qc != null) defaultData.in.qc = decimalZero
	fixData(defaultData, player);

	// Older text inputs could persist a numeric zero and keep parsing names as numbers.
	if (player.stat) {
		const stat = player.stat;
		if (typeof stat.customName !== "string") stat.customName = stat.customName ? String(stat.customName) : "";
		if (typeof stat.customHeightCm !== "string") stat.customHeightCm = String(stat.customHeightCm ?? "171");
	}

	for (layer in layers) {
		if (player[layer].best !== undefined)
			player[layer].best = new Decimal(player[layer].best);
		if (player[layer].total !== undefined)
			player[layer].total = new Decimal(player[layer].total);

		if (layers[layer].tabFormat && !Array.isArray(layers[layer].tabFormat)) {

			if (!Object.keys(layers[layer].tabFormat).includes(player.subtabs[layer].mainTabs))
				player.subtabs[layer].mainTabs = Object.keys(layers[layer].tabFormat)[0];
		}
		if (layers[layer].microtabs) {
			for (item in layers[layer].microtabs)
				if (!Object.keys(layers[layer].microtabs[item]).includes(player.subtabs[layer][item]))
					player.subtabs[layer][item] = Object.keys(layers[layer].microtabs[item])[0];
		}
	}
}
function fixData(defaultData, newData) {
	for (item in defaultData) {
		if (defaultData[item] == null) {
			if (newData[item] === undefined)
				newData[item] = null;
		}
		else if (Array.isArray(defaultData[item])) {
			if (newData[item] === undefined)
				newData[item] = defaultData[item];

			else
				fixData(defaultData[item], newData[item]);
		}
		else if (defaultData[item] instanceof Decimal) { // Convert to Decimal
			if (newData[item] === undefined)
				newData[item] = defaultData[item];

			else
				newData[item] = new Decimal(newData[item]);
		}
		else if ((!!defaultData[item]) && (typeof defaultData[item] === "object")) {
			if (newData[item] === undefined || (typeof defaultData[item] !== "object"))
				newData[item] = defaultData[item];

			else
				fixData(defaultData[item], newData[item]);
		}
		else {
			if (newData[item] === undefined)
				newData[item] = defaultData[item];
		}
	}
}
// Migrate before getStartPlayer supplies an empty "in" layer and new counters.
function restorePlayer(data) {
	if (data?.versionType === "c0v1d") {
		data.versionType = modInfo.versionType ?? getModID()
		data.version = VERSION.num
		data.realTimePlayed ??= Number(data.timePlayed) || 0

		if (data.e) {
			// In c0v1d, e owns Infecters even if a partial in record exists.
			const legacy = data.e
			data.in = {
				...data.in, ...legacy,
				infDisease: legacy.infDisease ?? legacy.diseases ?? data.in?.infDisease,
				infPower: legacy.infPower ?? legacy.power ?? data.in?.infPower,
				buyables: { ...data.in?.buyables, ...legacy.buyables },
				challenges: { ...data.in?.challenges, ...legacy.challenges },
			}
			delete data.e
			if (data.subtabs?.e) {
				data.subtabs.in = data.subtabs.e
				delete data.subtabs.e
			}
		}
		if (data.in) {
			const infecters = data.in
			infecters.infDisease ??= infecters.diseases
			infecters.infPower ??= infecters.power
			// Only resources and buyable levels are Decimals. Keep IDs and completion counts intact.
			for (const [key, value] of Object.entries(layers.in.startData())) {
				if (value instanceof Decimal && infecters[key] != null)
					infecters[key] = new Decimal(infecters[key])
			}
			if (Array.isArray(infecters.challPoints))
				infecters.challPoints = infecters.challPoints.map(value => new Decimal(value))
			for (const id of Object.keys(infecters.buyables ?? {}))
				infecters.buyables[id] = new Decimal(infecters.buyables[id])
		}
		if (data.stat?.customHeight != null)
			data.stat.customHeightCm ??= String(data.stat.customHeight)

		// Leave unported layer records intact, but never open their tabs.
		for (const key of ["tab", "lastSafeTab", "navTab"]) {
			if (data[key] === "e") data[key] = "in"
			if (data[key] != null && data[key] !== "none" && !Object.hasOwn(layers, data[key]))
				data[key] = key === "lastSafeTab" ? "in" : "tree-tab"
		}

		const f = data.f
		if (f) {
			const bought = id => f.buyables?.[id] ?? 0
			f.fDimsBought ??= F_DIM_IDS.map(bought)
			f.cDimsBought ??= C_DIM_IDS.map(bought)
			f.fMultBought ??= bought(31)
			f.fDimAuto = F_DIM_IDS.map((_, i) => f.fDimAuto?.[i] ?? (f["d" + (i + 1) + "auto"] === true))
		}
		if (data.a) {
			const ids = (data.a.achievements ?? []).filter(id =>
				/^\d+$/.test(id) && Object.hasOwn(layers.a.achievements, id))
			data.a.achievements = [...new Set(ids.map(Number))]
			data.a.points = data.a.total = data.a.best = data.a.achievements.length
		}
	}
	return Object.assign(getStartPlayer(), data)
}
function load() {
	let get = localStorage.getItem(getModID());

	if (get === null || get === undefined) {
		player = getStartPlayer();
		options = getStartOptions();
	}
	else {
		player = restorePlayer(JSON.parse(decodeURIComponent(escape(atob(get)))));
		fixSave();
		loadOptions();
	}

	if (options.offlineProd) {
		if (player.offTime === undefined)
			player.offTime = { remain: 0 };
		player.offTime.remain += (Date.now() - player.time) / 1000;
	}
	player.time = Date.now();
	versionCheck();
	changeTheme();
	changeTreeQuality();
	updateLayers();
	setupModInfo();

	setupTemp();
	updateTemp();
	updateTemp();
	updateTabFormats()
	loadVue();
	if (typeof app !== "undefined" && app?.$watch) watchAutosave(() => saveGame(true))
}

function loadOptions() {
	let get2 = localStorage.getItem(getModID()+"_options");
	if (get2) 
		options = Object.assign(getStartOptions(), JSON.parse(decodeURIComponent(escape(atob(get2)))));
	else 
		options = getStartOptions()
	if (themes.indexOf(options.theme) < 0) options.theme = "default"
	setAutosaveInterval(options.autosaveInterval)

}

function setupModInfo() {
	modInfo.changelog = changelog;
	modInfo.winText = winText ? winText : `Congratulations! You have reached the end and beaten this game, but for now...`;

}
function fixNaNs() {
	NaNcheck(player);
}
function NaNcheck(data) {
	for (item in data) {
		if (data[item] == null) {
		}
		else if (Array.isArray(data[item])) {
			NaNcheck(data[item]);
		}
		else if (data[item] !== data[item] || checkDecimalNaN(data[item])) {
			if (!NaNalert) {
				clearInterval(interval);
				NaNalert = true;
				alert("Invalid value found in player, named '" + item + "'. Please let the creator of this mod know! You can refresh the page, and you will be un-NaNed.")
				return
			}
		}
		else if (data[item] instanceof Decimal) {
		}
		else if ((!!data[item]) && (data[item].constructor === Object)) {
			NaNcheck(data[item]);
		}
	}
}
function encodedExport() {
	// Keep JSON.parse(atob(...)) compatible with Unicode player names.
	return btoa(JSON.stringify(player).replace(/[^\x00-\x7f]/g,
		ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0")))
}

async function copyExport(str, feedback) {
	try {
		await navigator.clipboard.writeText(str)
	} catch {
		const el = document.createElement("textarea")
		el.value = str
		document.body.appendChild(el)
		let copied = false
		try {
			el.select()
			copied = document.execCommand("copy")
		} catch {
			// Manual copy remains available when the browser blocks both APIs.
		} finally {
			el.remove()
		}
		if (!copied) return prompt("Copy your save manually", str)
	}
	feedback("copied")
}

function exportSave() {
	return copyExport(encodedExport(), saveFeedback)
}

function downloadSaveFile(encoded, feedback) {
	const link = document.createElement("a")
	let url
	try {
		const now = new Date()
		const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
			.map(value => String(value).padStart(2, "0")).join("-")
		url = URL.createObjectURL(new Blob([encoded], { type: "text/plain" }))
		link.href = url
		link.download = "The-Plague-Tree-save-" + date + ".txt"
		document.body.appendChild(link)
		link.click()
	} catch {
		return feedback("downloadFailed")
	} finally {
		link.remove()
		if (url) setTimeout(() => URL.revokeObjectURL(url), 1000)
	}
	feedback("downloaded")
}

function exportSaveFile() {
	downloadSaveFile(encodedExport(), saveFeedback)
}

function importSaveFile(feedback = saveFeedback) {
	const input = document.createElement("input")
	input.type = "file"
	input.accept = ".txt,text/plain"
	input.hidden = true
	input.onchange = async () => {
		const file = input.files[0]
		if (!file) return
		try {
			importSave(await file.text())
		} catch {
			feedback("importFailed")
		}
	}
	input.click()
}

function importSave(imported = undefined, forced = false, reload = () => window.location.reload()) {
	if (imported === undefined)
		imported = prompt("Paste your save here");
	if (imported === null) return
	const previous = player
	try {
		const data = JSON.parse(atob(imported))
		if (data?.points == null) throw Error("Invalid player")
		const tempPlr = restorePlayer(data);
		if (tempPlr.versionType != getModID() && !forced && !confirm("This save appears to be for a different mod! Are you sure you want to import?")) // Wrong save (use "Forced" to force it to accept.)
			return;
		player = tempPlr;
		player.versionType = getModID();
		fixSave();
		versionCheck();
		if (!save()) throw Error("Save failed")
	} catch (e) {
		player = previous
		return saveFeedback("importFailed")
	}
	reload()
}
function versionCheck() {
	let setVersion = true;

	if (player.versionType === undefined || player.version === undefined) {
		player.versionType = getModID();
		player.version = 0;
	}

	if (setVersion) {
		if (player.versionType == getModID() && VERSION.num > player.version) {
			player.keepGoing = false;
			if (fixOldSave)
				fixOldSave(player.version);
		}
		player.versionType = getStartPlayer().versionType;
		player.version = VERSION.num;
		player.beta = VERSION.beta;
	}
}
// Schedule on the page only, using real seconds even when game speed changes.
function watchAutosave(saveNow) {
	let timer
	app.$watch(() => options.autosave ? options.autosaveInterval : 0, seconds => {
		clearInterval(timer)
		if (!seconds) return
		timer = setInterval(() => {
			if (player && options.autosave && !(tmp.gameEnded && !player.keepGoing)) saveNow()
		}, seconds * 1000)
	}, { immediate: true })
	app.$once("hook:beforeDestroy", () => clearInterval(timer))
}

window.onbeforeunload = () => {
    if (player && options?.autosave) {
        save(false, true);
    }
};
