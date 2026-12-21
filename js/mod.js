let modInfo = {
	name: "The Plague Tree",
	author: "Vorona",
	pointsName: "cases",
	pointsNameSingular: "case",
	modFiles: ["layers.js", "tree.js"],
    allowSmall: true,

	discordName: "The Plague Tree Discord",
	discordLink: "https://discord.gg/C6RYUX9zqw",
	initialStartPoints: new Decimal (1), // Used for hard resets and new players
	offlineLimit: 1,  // In hours
}

// Set your version in num and name
let VERSION = {
	num: "0.6.26",
	name: "Vorona Cirus AnT-CTNA",
}

let changelog = `<h1>Changelog:</h1><br>
        <h3>v0.6.25</h3><br>
        - Added AnTNA<br>
        - Added 9 CTNA milestones<br>
        - Added 11 UnBoosted Virus upgrades<br>
        - Added 15 UnBoosted Virus milestones<br>
        - Added an UnBoosted Virus buyable<br>
        - Added 3 Booster upgrades<br>
        - Added an Unvaxxed Layer upgrade<br>
        - Added 6 Anti-Distancing upgrades<br>
        - Added 6 Achievements<br>
        v0.6.24.1<br>
        - Fixed T hotkey resetting for CTNA in 'Booster Vaccine' and getting kicked out of the challenge.<br>
        <h3>v0.6.24</h3><br>
        - Added Deadly Crows<br>
        - Added 5 UnBoosted Virus upgrades<br>
        - Added 11 UnBoosted Virus milestones<br>
        - Added 2 UnBoosted Virus buyables<br>
        - Added a Booster upgrade<br>
        - Added 2 Unvaxxed Layer upgrades<br>
        - Added 2 Anti-Distancing upgrades<br>
        - Added 5 Achievements<br>
        <h3>v0.6.23</h3><br>
        - Added Deadly Mutations<br>
        - Added 5 UnBoosted Virus upgrades<br>
        - Added 7 UnBoosted Virus milestones<br>
        - Added a Booster upgrade<br>
        - Added an Unvaxxed Layer upgrade<br>
        - Added 5 Anti-Distancing upgrades<br>
        - Added 5 Achievements<br>
        <h3>v0.6.22</h3><br>
        - Added an Unvaxxed Layer<br>
        - Added 6 UnBoosted Virus upgrades<br>
        - Added 3 UnBoosted Virus milestones<br>
        - Added a Booster upgrade<br>
        - Added an Anti-Distancing upgrade<br>
        - Added 3 Achievements<br>
        v0.6.21.1<br>
        - Fixed Corona Mutation 9+ cost<br>
        <h3>v0.6.21</h3><br>
        - Added mutated rRNA<br>
        - Added 12 UnBoosted Virus upgrades<br>
        - Added an Unvaxxed Layer upgrade<br>
        - Added a Booster upgrade<br>
        - Added 4 Anti-Distancing upgrades<br>
        - Added 4 Achievements<br>
        - Changed SARS Mutation names.<br>
        <h3>v0.6.20</h3><br>
        - Added UnBoosted Viruses<br>
        - Added an Unvaxxed Layer upgrade<br>
        - Added 2 Booster upgrades<br>
        - Added 6 Anti-Distancing upgrades<br>
        - Added 4 Achievements<br>
        - Fixed quarantine UC gain exponent applied 2x bug.<br>
        v0.6.19.1<br>
        - Added upgrade '73' softcap at 1 hour reset time<br>
        - Fixed AdChallenges NaN bug<br>
        <h3>v0.6.19</h3><br>
        - Added an Unvaxxed layer<br>
        - Added an Unvaxxed layer upgrade<br>
        - Added 2 Booster Upgrades<br>
        - Added 10 Anti-Distancing Upgrades<br>
        - Added 5 Achievements.<br>
        - Fixed hotkeys reset for unvaxxed layers without having it unlocked.<br>
        - Fixed 'autosave is off' bug.<br>
        v0.6.18.1<br>
        - Added Anti-Distancing softcaps<br>
        - Fixed 'Anti-Inactivated' achievement tooltip<br>
        <h3>v0.6.18</h3><br>
        - Added Anti-Distancing<br>
        - Added 4 Booster Upgrades<br>
        - Added an Unvaxxed layer Upgrade<br>
        - Added 5 Anti-Booster Upgrades<br>
        - Added 5 Achievements.<br>
        <h3>v0.6.17</h3><br>
        - Added Notations<br>
        - Added a Booster Upgrade<br>
        - Added an Unvaxxed layer Upgrade<br>
        - Added 3 Anti-Booster Upgrades<br>
        - Added 4 Achievements.<br>
        - Added a Layer.<br>
        v0.6.16.1<br>
        - Fixed cases gain too low bug in 'Booster Vaccine'<br>
        <h3>v0.6.16</h3><br>
        - Added 2 Booster Upgrades<br>
        - Added 6 Anti-Booster Upgrades<br>
        - Added 4 Achievements.<br>
        - Added a Layer.<br>
        <h3>v0.6.15</h3><br>
        - Added Anti-Boosters<br>
        - Added 5 Achievements.<br>
        - Added a Layer.<br>
        - Added Singular/Plural words.<br>
        v0.6.14.1<br>
        - Fixed 'You are past endgame' bug<br>
        - Fixed Unvaxxed Layer upgrades that aren't tsupposed to be buyable out of 'Booster Vaccine'<br>
        <h3>v0.6.14</h3><br>
        - Added a Challenge.<br>
        - Added a Buyable.<br>
        - Added a Side Layer.<br>
        - Added 2 Layers.<br>
        - Added 3 Achievements.<br>
        - Added Cases Representation (from NG+++).<br>
        - Changed Anti-Roulette clickables.<br>
        v0.6.13.1<br>
        - Fixed Green Lose Streak bug<br>
        <h3>v0.6.13</h3><br>
        - Added AdVaccines.<br>
        - Added Adverse Challenges.<br>
        - Added 3 Anti-Roulette clickables.<br>
        - Added 5 Achievements.<br>
        - Added an Achievement Reward (Corona GAS).<br>
        <h3>v0.6.12</h3><br>
        - Added Adverse Vaxxers.<br>
        - Added 3 Adverse Vaccines.<br>
        - Added 3 Achievements.<br>
        <h3>v0.6.11</h3><br>
        - Added Adverse Vaccines.<br>
        - Added 2 Vaccination upgrades.<br>
        - Added 2 Achievements.<br>
        <h3>v0.6.10</h3><br>
        - Added Vaccination.<br>
        - Added an Adverse Effect upgrade.<br>
        - Added 2 Achievements.<br>
        v0.6.9.2<br>
        - Fixed replicator effect bug.<br>
        v0.6.9.1<br>
        - Fixed In'F'inite CASES Achievement bug.<br>
        <h3>v0.6.9</h3><br>
        - Added 6 Adverse Effect upgrades.<br>
        - Added an Adverse Effect Buyable.<br>
        - Added 2 Achievements.<br>
        <h3>v0.6.8</h3><br>
        - Added Adversities.<br>
        - Added 2 Adverse Effect Buyables.<br>
        - Added 3 Achievements.<br>
        v0.6.7.2<br>
        - Added 2 Achievement Rewards.<br>
        v0.6.7.1<br>
        - Fixed Adverse buyable name and display.<br>
        - Fixed Self Green and ExpoEffect upgrade display bug.<br>
        <h3>v0.6.7</h3><br>
        - Added Adverse Effects.<br>
        - Added 2 Anti-Vaxxer Buyables.<br>
        - Added 3 Achievements.<br>
        <h3>v0.6.6</h3><br>
        - Added Side Effects.<br>
        - Added 4 Anti-Vaxxer Buyables.<br>
        - Added 3 Achievements.<br>
        - Fixed NaN casual bug.<br>
        <h3>v0.6.5</h3><br>
        - Added Anti-Vaxxers.<br>
        - Added an Anti-Masker buyable.<br>
        - Added 3 Anti-Roulette Buyables.<br>
        - Added 7 Achievements.<br>
        - Added Update rate slider.<br>
        <h3>v0.6.4</h3><br>
        - Added Green Bets.<br>
        - Added 4 Anti-Roulette Buyables.<br>
        - Added 4 Achievements.<br>
        - Changed Shift to Ctrl to pin tooltips.<br>
        <h3>v0.6.3</h3><br>
        - Added Anti-Roulette.<br>
        - Added 2 Anti-Masker Buyables.<br>
        - Added 4 Achievements.<br>
        v0.6.2.1<br>
        - Fixed News ticker bug.<br>
        - Fixed OOM/s bug.<br>
        - Fixed Dimension cost bug.<br>
        <h3>v0.6.2</h3><br>
        - Added Anti-Maskers.<br>
        - Added 3 Buyables.<br>
        - Added 2 Achievements.<br>
        <h3>v0.6.1</h3><br>
        - Added 5 Milestones.<br>
        - Added 6 Buyables.<br>
        - Added 4 Achievements.<br>
        <h2 style = color:#93d281;>v0.6</h2><br>
        - Added CTNA.<br>
        - Added 3 more mRNA upgrades.<br>
        - Added 8 more Achievements.<br>
        <h3>v0.5.7</h3><br>
        - Added CRNA.<br>
        - Added 4 Achievements.<br>
        <h3>v0.5.6</h3><br>
        - Added Corona Mutations.<br>
        - Added 2 Achievements.<br>
        <h3>v0.5.5</h3><br>
        - Added MMNA.<br>
        - Added 2 Achievements.<br>
        <h3>v0.5.4</h3><br>
        - Added mRNA.<br>
        - Added 3 Achievements.<br>
        <h3>v0.5.3</h3><br>
        - Added Molecules.<br>
        - Added 3 Achievements.<br>
        <h3>v0.5.2</h3><br>
        - Added RNA.<br>
        - Added 2 Achievements.<br>
        - Added 2 Milestones.<br>
        <h3>v0.5.1</h3><br>
        - Added 6 Infecter and Quarantine Upgrades.<br>
        - Added a buyable.<br>
        - Made the game less laggy<br>
        <h2 style = color:#93d281;>v0.5</h2><br>
        - Added Infecters.<br>
        - Added 7 more CV upgrades.<br>
        - Added 11 more Achievements.<br>
        <h3>v0.4.4</h3><br>
        - Added Casual Virus.<br>
        - Added more Casualty upgrades.<br>
	    <h3>v0.4.3</h3><br>
		- Added News Button.<br>
        - Added Casualty (Infinity in AD).<br>
        <h3>v0.4.2</h3><br>
		- Added News Ticker.<br>
        - Added Fatality Dimension Shifts.<br>
        <h3>v0.4.1</h3><br>
		- Added Fatality.<br>
        - Added Achievements.<br>
        <h2 style = color:#93d281;>v0.4</h2><br>
		- Added Symptom Challenges.<br>
        - Rebalanced.<br>
        <h3>v0.3.3</h3><br>
        - Added Deaths.<br>
        <h3>v0.3.2</h3><br>
		- Added Recoveries.<br>
        - Added more symptom upgrades.<br>
        <h3>v0.3.1</h3><br>
        - Added Symptoms.<br>
        <h2 style = color:#93d281;>v0.3</h2><br>
		- Added Uncoater Challenges.<br>
        - Added more uncoater upgrades.<br>
        <h3>v0.2.2</h3><br>
		- Added more uncoater upgrades.<br>
        - Made 1st uncoater upgrade based on best.<br>
        <h3>v0.2.1</h3><br>
		- Added Uncoaters.<br>
        - Added (hardcapped).<br>
        - Renamed to Plague Tree (Vorona Cirus Treesease).<br>
        <h2 style = color:#93d281;>v0.2</h2><br>
        - Added Statistics.<br>
        - Added Replicators.<br>
        - Added (softcapped).<br>
        - Renamed to Vorona Cirus Treesease.<br>
        <h2 style = color:#93d281;>v0.1</h2><br>
        - Release (COVID Tree).<br>
        - Added Virus Points.<br>
        - Added Cases.<br>
    `
let winText = `Congratulations! You have reached the end and infected this game, but for now...`


// If you add new functions anywhere inside of a layer, and those functions have an effect when called, add them here.
// (The ones here are examples, all official functions are already taken care of)
var doNotCallTheseFunctionsEveryTick = ["blowUpEverything"]

function convertToB16(n){
    let codes = {
            0: "0",
            1: "1",
            2: "2",
            3: "3",
            4: "4",
            5: "5",
            6: "6",
            7: "7",
            8: "8",
            9: "9",
            10: "A",
            11: "B",
            12: "C",
            13: "D",
            14: "E",
            15: "F",
    }
    let x = n % 16
    return codes[(n-x)/16] + codes[x]
}

function getUndulatingColor(period = Math.sqrt(760)){
        let t = new Date().getTime()
        let a = Math.sin(t / 1e3 / period * 2 * Math.PI + 0) 
        let b = Math.sin(t / 1e3 / period * 2 * Math.PI + 2)
        let c = Math.sin(t / 1e3 / period * 2 * Math.PI + 4)
        a = convertToB16(Math.floor(a*128) + 128)
        b = convertToB16(Math.floor(b*128) + 128)
        c = convertToB16(Math.floor(c*128) + 128)
        return "#"+String(a) + String(b) + String(c)
}

function getStartPoints(){
    return new Decimal(modInfo.initialStartPoints)
}

// Determines if it should show points/sec
function canGenPoints(){
	return hasUpgrade("v", 11)
}

function getPointGenMult() {
    const UC22 = challengeCompletions("u", 11) + challengeCompletions("u", 12) + challengeCompletions("u", 21) + challengeCompletions("u", 22) - 4
    const UC22mult = Decimal.pow(5, UC22)
	let mult = tmp.i.effect.mul(tmp.r.effect[0]).mul(tmp.u.effect[0]).mul(tmp.a.effect)
    .mul(tmp.s.sevEffect).mul(tmp.d.effect).mul(tmp.f.effect[0])
	if (hasUpgrade("v", 12)) mult = mult.mul(upgradeEffect("v", 12))
	if (hasUpgrade("v", 13)) mult = mult.mul(upgradeEffect("v", 13))
	if (hasUpgrade("v", 21)) mult = mult.mul(upgradeEffect("v", 21))
    if (inChallenge("u", 22)) mult = mult.mul(UC22mult)
	return mult
}

function getPointGenExp() {
    let exp = buyableEffect("d", 13).mul(tmp.in.infPowerEff[0])
    if (inChallenge("s", 11)) exp = exp.mul(0.1)
    if (inChallenge("s", 12)) exp = exp.mul(0.01)
    if (inChallenge("s", 21)) exp = exp.mul(0.03)
    if (hasUpgrade("d", 43)) exp = exp.mul(upgradeEffect("d", 43))
    if (hasUpgrade("f", 43)) exp = exp.mul(upgradeEffect("f", 43))
    if (hasUpgrade("f", 44)) exp = exp.mul(upgradeEffect("f", 44))
    if (hasUpgrade("f", 95)) exp = exp.mul(upgradeEffect("f", 95))
    if (hasUpgrade("f", 125)) exp = exp.mul(upgradeEffect("f", 125))
    if (hasUpgrade("f", 156)) exp = exp.mul(upgradeEffect("f", 156))
    if (hasUpgrade("f", 143)) exp = exp.mul(upgradeEffect("f", 143)[1])
    if (hasUpgrade("f", 157)) exp = exp.mul(upgradeEffect("f", 157)[1])
    return exp
}

function getPointGenDil() {
    let exp = decimalOne
    if (hasUpgrade("f", 144)) exp = exp.mul(upgradeEffect("f", 144))
    if (hasUpgrade("f", 176)) exp = exp.mul(upgradeEffect("f", 176))
    if (hasUpgrade("in", 133)) exp = exp.mul(upgradeEffect("in", 133))
    if (hasUpgrade("in", 153)) exp = exp.mul(upgradeEffect("in", 153))
    return exp
}

function getPointGenSlog() {
    // slog.sub(1) is equal to a log10(x), slog.sub(2) is equal to a log10(log10(x))
    let slog = decimalZero
    if (inChallenge("in", 12) || player.in.inQuarantine) slog = slog.sub(1) 
    return slog
}

// Calculate points/sec!
function getPointGen() {
	if(!canGenPoints())
		return new Decimal(0)

	const mult = getPointGenMult()
    const exp = getPointGenExp()
    const dil = getPointGenDil()
    const slog = getPointGenSlog()
    const cap = tmp.in.immCap
	let gain = slogadd(new Decimal(0.1).mul(mult).pow(exp).dilate(dil), slog).min(cap)
	return gain
}

// You can add non-layer related variables that should to into "player" and be saved here, along with default values
function addedPlayerData() { return {
}}

// Display extra things at the top of the page
var displayThings = [
    function(){
        const target = format("eeeee6e15")
        const rainbow = (options.theme || "plague") === "plague" ? "" : ' style="--endgame-color:' + getUndulatingColor() + '"'
        const number = '<h2 class="endgame-target"' + rainbow + '>' + target + '</h2>'
		let a = "Current endgame: "+number+" cases in 'Booster Vaccine' (v0.6.25)"
        let b = ""//inChallenge("ct",32)?"<br>'Booster Vaccine' progress: "+format(slog10(player.points.max(1)).div(Decimal.dNumberMax.log10()).mul(100))+"%":""
        
		return a + b + (options.autosave ? "" : ". Warning: autosave is off")
	},
	
    function() {
        const elapsed = (Date.now() - player.lastSave) / 1000
        let text = "Last save was " + formatTime(elapsed) + " ago."

        if (lastTenTicks.length > 0) {
            const total = lastTenTicks.reduce((a, b) => a + b, 0)
            const average = total / lastTenTicks.length

            text += " Average tick time: " + average.toFixed(4) + "ms/tick."
        }

        if (isEndgame()) {
            text += makeBlue(
                "<br>You are past endgame,<br>and the game might not be balanced here."
            )
        }

        return text
    }

]
// Determines when the game "ends"
function isEndgame() {
	return player.points.gte(new Decimal("eeee280000000"))
}



// Less important things beyond this point!

// Style for the background, can be a function
var backgroundStyle = {

}

// You can change this if you have things that can be messed up by long tick lengths
function maxTickLength() {
	return(3600) // Default is 1 hour which is just arbitrarily large
}

// Use this if you need to undo inflation from an older version. If the version is older than the version that fixed the issue,
// you can cap their current resources with this.
function fixOldSave(oldVersion){
}
