// Plague Tree news ticker (self-contained: component + styles + news data).
// Needs: Vue 2 loaded first, and `options.news` (boolean) in getStartOptions().
(function () {
	"use strict";

	// ---------------- Settings ----------------
	const NEWS_SPEED = 160          // scroll speed in pixels per second
	// Stock layout: "i" icon spans 50-90px (40px tall). We want equal 14px gaps:
	//   i (50-90) | 14px | news (104-134) | 14px | discord (148-188)
	const TOGGLE_TOP = "104px"      // news icon position
	const DISCORD_TOP = "148px"     // Discord icon is pushed down to make room
	const TOGGLE_LEFT = "9px"
	const TOGGLE_SIZE = "30px"
	// Set on <html> so the scrollable panes can stop above the ticker.
	const LAYER_OFFSET_VAR = "--ticker-height"

	// ---------------- News data ----------------
	// n(textFunction, showFunction). Both are only evaluated for the message that gets picked,
	// so conditions and dynamic text cost nothing while the ticker is off-screen or idle.
	const n = (text, show) => ({ text, show: show || (() => true) })

	// Always-available messages
	const BASE_NEWS = [
		"Virus detected!",
		"This news ticker is not what you anticipated",
		"The 7th Infectivity upgrade looking kinda sus, vote it out.",
		"too short 1/0",
		"New worrying disease spreading! A diagnostic team has identified a new disease which has been named Vorona Cirus. It is quite severe and must be investigated further.",
		"How many ticks can a tick tick at?",
		"6 feet apart",
		"Next second in 0.0000555 updates",
		"9th dimesion wehn???",
		"Every 18000 seconds in Africa, 5 hours pass. Together we can stop this.",
		"MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM-sorry that wasn't my keyboard, that was actually my microwave. Ooh, my pizza's ready!",
		"Next update in 4.99999 hours",
		"There are no healthy people left in the world: The last healthy person on the planet recently became infected with Vorona Cirus",
		"You can't reach F1.79e308 (yet)",
		"Vorona Cirus begins in China",
		"I dare you to click this news ticker.",
		"BREAKING NEWS: 1.8e308 cases of Vorona Cirus reported.",
		"This news ticker is (softcapped) so you can't re..",
		"Ow, that hurt! Stop clicking me!",
		"Going horizontal is fun! Weeeeeeeeeeeeee!",
		"This statement is false.",
		"read homestuck plz",
		"IRON 308.25",
		"First death : First death from Vorona Cirus has been confirmed. Bad luck or the beginning of something terrible?",
		"screw this, im touching virus",
		"Vorona Cirus placed on Watch List: Vorona Cirus has been placed on watchlist. Already dangerous, governments are warned that it could become unstoppable",
		"Rio Olympics infect Brazil!: People infected with Vorona Cirus came to Rio and spread their disease. It should have never went on!",
		"'are the newsticker messages all going to be dumb, like the ones in AD?' - gapples2",
		"To prevent infection and to slow transmission of COVID-19, Wash your hands regularly with soap and water, or clean them with alcohol-based hand rub. Maintain at least 1 metre distance between you and people coughing or sneezing. Avoid touching your face. Cover your mouth and nose when coughing or sneezing. Stay home if you feel unwell. Refrain from smoking and other activities that weaken the lungs. Practice physical distancing by avoiding unnecessary travel and staying away from large groups of people.",
		"The English greeting is not present in Virus speak.",
		"We dug a big hole to store this virus... Adele's rolling in it.",
		"Breaking news! Hevipelle has just announced that the buy max button is in fact going to be removed!",
		"Please insert Disc -1.8e308 to continue playing Plague Tree™.",
		"I have a 9th, i have a dimension... UHH... IT DOESN'T EXIST!",
		"Someone once told me that virus is gonna roll me. I ain't the sharpest corona in the shed. WELL, the Plague start coming and they don't stop coming...",
		"We have updated our Plague Privacy Policy.",
		"THIS JUST IN: Man makes an hour long rant about timewalls",
		"New news or old news? News you knew(knew new news) or news you dont know? (New new news) -DeadlyEwookie",
		"'and also' -TheMKeyHolder",
		"Incremental game gets copyright strike for stealing unfunity.",
		"suggest more news here",
		"This isn’t the real AD... so maybe it could have a 9th Dimension? :thinking: ",
		"*sigh*",
		"max mall is working -reda",
		"TMTT is unrealistic because it implies that finished Despacit mods exist",
		"There exists, encoded, visible Reality leaks, potentially.",
		"120% of code is copy pasted from stack overflow",
		"Correction: Time reversal is the only innovative feature of the game",
		"do it that way we can put memes in general",
		"usa is dumb and i am in the usa",
		"although bee megalovania might make nice white noise to sleep to",
		"(softcaped)",
		"'i will break your nico nico kneecaps' -despacit",
		"because mac was removed from mac -yahtzee master",
		"WAIT I thought i fixed that goddamnit",
		"NG+5C when",
		"Console ERROR Incremental",
		"making a bazillion mods is what i do -despacit",
		"jimmy electron",
		"Don't ever beg for stars for else.",
		"incremental is just advanced waiting",
		"guys if you star this you will get free bobux",
		"gramer™️",
		"Florida Man attempts to port Plague Tree to PICO-8, is stopped by the heat death of the device.",
		"Mystery Plague is real: Investigations prompted by recent riots find that the Mystery Plague is real and spreading fast. It has been named Vorona Cirus.",
		"The question is out: Can Plague Tree run Doom?",
		"Riots over 'Vorona Cirus': Severe riots have erupted over the so called 'Vorona Cirus'. The government pledges to fund a medical investigation.",
		"Off the rails and into the dumpster -Acamaeda",
		"I actually think I might make a prestige tree mod with a news ticker",
		'"Vorona has no balance" and other hilarious jokes to tell yourself',
		"Sacrifice isn't reset on crunch.",
		"unsoftcapped stole some Prestige Game news tickers. I don't care about it, I just wanted to say that",
		"Damn, just got NaN'd halfway through Plague Tree",
		"You've just been news tickered, send a screenshot of this news ticker to get un-news tickered",
		":angry: -Dasani",
		'Petition to call F notation "Science Fiction Notation"',
	].map(s => n(() => s))

	// Messages that react to your save
	const CONTEXT_NEWS = [
		// Cases
		n(() => "Patient zero has been identified. He is not cooperating.", () => player.points.lt(100)),
		n(() => "Health officials confirm " + formatWhole(player.points) + " cases and counting.", () => canGenPoints()),
		n(() => "Health officials estimate " + format(displayRate(tmp.pointGen)) + " new cases per second. They stopped estimating shortly after.", () => canGenPoints()),
		n(() => "Case numbers now exceed the number of people who can spell 'Cirus' correctly.", () => player.points.gte(1e3)),
		n(() => "Local hospital runs out of beds, then floors, then hallways.", () => player.points.gte(1e6)),
		n(() => "Cases surpass the population of a large city. Authorities politely request that it stops.", () => player.points.gte(1e7)),
		n(() => "More cases than humans on Earth. Re-infection is being 'investigated.'", () => player.points.gte(tmp.i.requires)),
		n(() => "Cases now exceed the number of atoms in a grain of sand. Sand has filed a complaint.", () => player.points.gte(1e20)),
		n(() => "Scientists stop counting cases and begin counting orders of magnitude of regret.", () => player.points.gte(1e50)),
		n(() => "Cases exceed the number of atoms in the observable universe. The universe has asked for a refund.", () => player.points.gte(1e80)),
		n(() => "The end is near. For you. For the virus, it is only the beginning.", () => player.points.gte("e250000000")),

		// Virus layer
		n(() => "Researchers have collected " + formatWhole(player.v.points) + " virus points. Nobody asked them to.", () => player.v.points.gte(1)),
		n(() => "Each case now infects " + format(upgradeEffect("v", 12)) + " others on average, pending a handshake.", () => hasUpgrade("v", 12)),
		n(() => "Transmission rates are linked to virus points. Epidemiologists are linking their own paychecks too.", () => hasUpgrade("v", 13)),
		n(() => "Cases are spreading because there are cases. Scientists call this a feedback loop. Everyone else calls it a bad time.", () => hasUpgrade("v", 21)),
		n(() => "Contaminated surfaces now outnumber clean ones. Cleaning supplies sold out in 4 minutes.", () => hasUpgrade("v", 22)),
		n(() => "The virus learns from every upgrade it gets. Please stop upgrading it.", () => hasUpgrade("v", 23)),
		n(() => "Virus points now boost virus points. Yes, that is exactly what it sounds like.", () => hasUpgrade("v", 31)),
		n(() => "Experts recommend a booster shot. Vorona Cirus got one first.", () => hasUpgrade("v", 32)),
		n(() => "Food safety inspectors resign after reading the contamination report out loud.", () => hasUpgrade("v", 33)),
		n(() => player.v.upgrades.length + " virus upgrades acquired. The virus is very proud of itself.", () => player.v.upgrades.length >= 3),

		// Infectivity layer
		n(() => "Infectivity is available. Please do not touch your face.", () => player.i.total.lt(1) && player.points.gte(4e9)),
		n(() => "Infectivity is boosting cases by x" + format(tmp.i.effect) + ". It is the virus's way of saying hello.", () => player.i.points.gte(1)),
		n(() => "Virus knowledge now survives every reset. Textbooks say 'it's just like the last one, but worse.'", () => hasMilestone("i", 0)),
		n(() => "Virus points now generate on their own. Scientists confirm that nobody is in charge.", () => hasMilestone("i", 1)),
		n(() => "Infectivity boosts virus points. Epidemiologists boost their coffee intake in response.", () => hasUpgrade("i", 11)),
		n(() => "Air transmission confirmed. Please hold your breath until further notice. Further notice: never.", () => hasUpgrade("i", 12)),
		n(() => "Resistance is not futile. It is, however, extremely contagious.", () => hasUpgrade("i", 13)),
		n(() => "Everyone is susceptible. Even you. Especially you.", () => hasUpgrade("i", 21)),
		n(() => "Drug resistance detected. Pills now come with an apology.", () => hasUpgrade("i", 22)),
		n(() => "The virus now survives on doorknobs, phone screens and your lunch. Environmental hardening complete.", () => hasUpgrade("i", 23)),

		// Random flavor
		n(() => "RARE: A patient recovered. It was a clerical error and has been corrected.", () => Math.random() < 0.05),
		n(() => "RARE: The virus apologized. It did not mean it.", () => Math.random() < 0.03),
		n(() => "Scientists say the curve is flattening. They are looking at it upside down.", () => Math.random() < 0.3),
		n(() => "Hand sanitizer sales are up " + format(player.points.add(1).log10().add(1).mul(100)) + "%. Hand sanitizer is also sick.", () => canGenPoints() && Math.random() < 0.3),
	]

	const ALL_NEWS = BASE_NEWS.concat(CONTEXT_NEWS)

	// Pick a random message whose condition currently holds (never the same one twice in a row)
	function pickNews(lastIndex) {
		for (let tries = 0; tries < 60; tries++) {
			const i = Math.floor(Math.random() * ALL_NEWS.length)
			if (i === lastIndex) continue
			try {
				const entry = ALL_NEWS[i]
				if (entry.show()) return { index: i, text: entry.text() }
			} catch (e) {
				// A broken condition should never stop the ticker
			}
		}
		const i = Math.floor(Math.random() * BASE_NEWS.length)
		return { index: i, text: BASE_NEWS[i].text() }
	}

	// ---------------- Styles ----------------
	const css = `
	.news-ticker {
		will-change: transform;
		backface-visibility: hidden;
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		height: 30px;
		display: flex;
		align-items: center;
		overflow: hidden;
		background: rgba(0, 0, 0, 0.78);
		border-top: 2px solid var(--points, #ffffff);
		z-index: 30001;
		cursor: pointer;
		text-align: left;
	}
	.news-ticker-badge { display: none; }
	.news-ticker-track { display: contents; }
	body[data-theme="plague"] .news-ticker {
		background: linear-gradient(180deg, #320707 0%, #110303 100%);
		border-top: 2px solid #e62222;
		box-shadow: 0 -3px 9px rgba(230, 34, 34, 0.32);
	}
	body[data-theme="plague"] .news-ticker-badge {
		display: block;
		flex: none;
		z-index: 1;
		margin: 0;
		padding: 0 12px;
		background: #b80000;
		border-right: 1px solid #ff6565;
		color: #fff;
		font-size: 14px;
		line-height: 30px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	body[data-theme="plague"] .news-ticker-track {
		display: block;
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-align: left;
	}
	.news-ticker-text {
		display: inline-block;
		white-space: nowrap;
		margin: 0;
		text-align: left;
		font-size: 16px;
		font-weight: bold;
		color: #ffffff;
		will-change: transform;
		transform: translateX(100vw);
	}
	#newsToggle {
		position: absolute;
		top: ${TOGGLE_TOP};
		left: ${TOGGLE_LEFT};
		width: ${TOGGLE_SIZE};
		height: ${TOGGLE_SIZE};
		cursor: pointer;
		color: #41f5f5;
	}
	#discord { top: ${DISCORD_TOP} !important; }
	#newsToggle svg { width: 100%; height: 100%; display: block; }
	#newsToggle:hover { transform: scale(1.2, 1.2); }
	#newsToggle .newsStrike { display: none; }
	#newsToggle.newsOff { color: #8a8a8a; }
	#newsToggle.newsOff .newsStrike { display: block; }
	`
	const style = document.createElement("style")
	style.textContent = css
	document.head.appendChild(style)

	// ---------------- Component ----------------
	Vue.component("news-ticker", {
		template: `
			<div class="news-ticker instant" v-show="enabled" v-on:click="skip" v-on:mouseenter="hover(true)" v-on:mouseleave="hover(false)">
				<span class="news-ticker-badge">☣ NEWS</span>
				<div class="news-ticker-track">
					<div class="news-ticker-text instant" ref="text"></div>
				</div>
			</div>
		`,
		computed: {
			enabled() { return typeof options !== "undefined" && !!options.news }
		},
		watch: {
			enabled(on) {
				if (on) this.$nextTick(() => { this.syncLayoutOffset(); this.start() })
				else {
					this.stop()
					this.syncLayoutOffset()
				}
			}
		},
		created() {
			// Plain (non-reactive) state
			this.running = false
			this.last = -1
			this._anim = null
			this._hover = false
		},
		mounted() {
			this.syncLayoutOffset()
			if (this.enabled) this.start()
		},
		beforeDestroy() {
			this.stop()
			document.documentElement.style.setProperty(LAYER_OFFSET_VAR, '0px')
		},
		methods: {
			syncLayoutOffset() {
				// Measure the visible ticker (30px + 2px border). v-show's display
				// change must settle first, so toggles call this from $nextTick.
				const el = this.enabled ? this.$el : null
				document.documentElement.style.setProperty(LAYER_OFFSET_VAR, (el ? el.offsetHeight : 0) + 'px')
			},
			start() {
				if (this.running) return
				this.running = true
				this.next()
			},
			stop() {
				this.running = false
				if (this._anim) {
					this._anim.onfinish = null
					this._anim.cancel()
					this._anim = null
				}
				const el = this.$refs.text
				if (el) el.innerHTML = ""
			},
			next() {
				const el = this.$refs.text
				if (!this.running || !el) return
				const news = pickNews(this.last)
				this.last = news.index
				el.innerHTML = news.text

				const parentWidth = el.parentElement.clientWidth || this.$el.clientWidth
				const textWidth = el.offsetWidth
				const distance = parentWidth + textWidth + 20

				// Transform-only animation: runs on the compositor, costs almost nothing per frame
				const anim = el.animate(
					[
						{ transform: "translateX(" + parentWidth + "px)" },
						{ transform: "translateX(" + (-textWidth - 5) + "px)" },
					],
					{ duration: (distance / NEWS_SPEED) * 1000, easing: "linear", fill: "forwards" }
				)
				anim.onfinish = () => this.next()
				this._anim = anim
				if (this._hover) anim.pause()
			},
			skip() {
				if (!this.running) return
				if (this._anim) {
					this._anim.onfinish = null
					this._anim.cancel()
				}
				this.next()
			},
			hover(on) {
				this._hover = on
				if (!this._anim) return
				if (on) this._anim.pause()
				else this._anim.play()
			},
		},
	})
})()
