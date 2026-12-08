(function () {
	'use strict';

	var logic = window.ColorLogic;
	var CHANNELS = ['red', 'green', 'blue'];
	var DEFAULT_HINT = document.getElementById('hint').innerHTML;

	var state = {
		ranges: logic.defaultRanges(),
		accepted: false,      // nothing flashes until the warning is accepted
		paused: false,
		safeMode: true,
		lastChangeAt: null,   // shared by mouse and auto mode, so together they respect the limit
		lastRealChangeAt: null, // when the color really changed; safe mode is checked against this
		auto: null            // { startedAt, durationMs, rateMs, frameId, secondsLeft }
	};

	var el = {
		hint: document.getElementById('hint'),
		warningDialog: document.getElementById('warningDialog'),
		acceptWarning: document.getElementById('acceptWarning'),
		settingsDialog: document.getElementById('settingsDialog'),
		unsafeDialog: document.getElementById('unsafeDialog'),
		duration: document.getElementById('timeDuration'),
		rate: document.getElementById('rateOfChanges'),
		formError: document.getElementById('formError'),
		rateNote: document.getElementById('rateNote'),
		safeMode: document.getElementById('safeMode'),
		auto: document.getElementById('automateChangeBackground'),
		autoStatus: document.getElementById('autoStatus'),
		defaults: document.getElementById('defaultValues')
	};

	// ---- Color changes -------------------------------------------------

	function minIntervalForMouse() {
		return state.safeMode ? logic.SAFE_MIN_INTERVAL_MS : 0;
	}

	/**
	 * Changes the background if the rate limit allows it. Returns true when it changed.
	 * Drift compensation is used only outside safe mode, where gaps may never be shorter than the limit.
	 */
	function tryChangeColor(source, intervalMs, now, compensateDrift) {
		if (!state.accepted || state.paused || !logic.canChange(now, state.lastChangeAt, intervalMs)) {
			return false;
		}
		// lastChangeAt may lag behind the real change (drift compensation outside safe mode),
		// so after turning safe mode back on the limit must be checked against the real time.
		if (state.safeMode && !logic.canChange(now, state.lastRealChangeAt, logic.SAFE_MIN_INTERVAL_MS)) {
			return false;
		}
		var rgb = logic.randomColor(state.ranges);
		document.body.style.backgroundColor = logic.toCssRgb(rgb);
		state.lastChangeAt = logic.nextLastChange(state.lastChangeAt, now, intervalMs, compensateDrift);
		state.lastRealChangeAt = now;
		console.log(source, logic.toCssRgb(rgb), logic.toHex(rgb));
		return true;
	}

	document.addEventListener('pointermove', function () {
		tryChangeColor('background', minIntervalForMouse(), performance.now(), false);
	});

	// ---- Auto mode: one requestAnimationFrame loop instead of hundreds of timeouts ----

	function startAuto(durationS, rateMs) {
		cancelAuto();
		state.auto = {
			startedAt: performance.now(),
			durationMs: durationS * 1000,
			rateMs: rateMs,
			frameId: 0,
			secondsLeft: null
		};
		state.auto.frameId = requestAnimationFrame(tick);
	}

	function tick(now) {
		var auto = state.auto;
		if (!auto) {
			return;
		}
		var elapsed = now - auto.startedAt;
		if (elapsed >= auto.durationMs) {
			stopAuto('finished');
			return;
		}
		// Safe mode is read on every frame, so toggling it applies immediately.
		tryChangeColor('automate background', logic.effectiveIntervalMs(auto.rateMs, state.safeMode), now, !state.safeMode);

		var secondsLeft = Math.ceil((auto.durationMs - elapsed) / 1000);
		if (secondsLeft !== auto.secondsLeft) {
			auto.secondsLeft = secondsLeft;
			el.autoStatus.textContent = '(running, ' + secondsLeft + ' s left)';
		}
		auto.frameId = requestAnimationFrame(tick);
	}

	function cancelAuto() {
		if (state.auto) {
			cancelAnimationFrame(state.auto.frameId);
			state.auto = null;
		}
	}

	function stopAuto(reason) {
		cancelAuto();
		el.auto.checked = false;
		el.autoStatus.textContent = reason ? '(' + reason + ')' : '';
	}

	el.auto.addEventListener('change', function () {
		if (!el.auto.checked) {
			stopAuto('stopped');
			return;
		}
		var settings = readTimingSettings();
		if (!settings) {
			el.auto.checked = false;
			return;
		}
		startAuto(settings.durationS, settings.rateMs);
	});

	// ---- Form validation -----------------------------------------------

	function readTimingSettings() {
		var durationS = logic.parsePositiveInt(el.duration.value);
		var rateMs = logic.parsePositiveInt(el.rate.value);
		el.duration.setAttribute('aria-invalid', String(durationS === null));
		el.rate.setAttribute('aria-invalid', String(rateMs === null));
		if (durationS === null || rateMs === null) {
			el.formError.textContent = 'Duration and rate must be whole numbers greater than 0.';
			el.formError.hidden = false;
			return null;
		}
		el.formError.hidden = true;
		return { durationS: durationS, rateMs: rateMs };
	}

	function updateRateNote() {
		var rateMs = logic.parsePositiveInt(el.rate.value);
		var limited = state.safeMode && rateMs !== null && rateMs < logic.SAFE_MIN_INTERVAL_MS;
		el.rateNote.hidden = !limited;
		el.rateNote.textContent = limited
			? 'Safe mode: the color will change at most every ' + logic.SAFE_MIN_INTERVAL_MS + ' ms.'
			: '';
	}

	function clearFormError() {
		el.formError.hidden = true;
		el.duration.removeAttribute('aria-invalid');
		el.rate.removeAttribute('aria-invalid');
	}

	el.rate.addEventListener('input', function () {
		clearFormError();
		updateRateNote();
	});
	el.duration.addEventListener('input', clearFormError);

	// ---- Safe mode -----------------------------------------------------

	// Built into the page instead of window.confirm(), which sandboxed frames refuse.
	el.safeMode.addEventListener('change', function () {
		if (el.safeMode.checked) {
			state.safeMode = true;
			updateRateNote();
			return;
		}
		el.safeMode.checked = true; // stays on until the user confirms
		el.unsafeDialog.returnValue = '';
		el.unsafeDialog.showModal();
	});

	el.unsafeDialog.addEventListener('close', function () {
		var turnOff = el.unsafeDialog.returnValue === 'off';
		el.safeMode.checked = !turnOff;
		state.safeMode = !turnOff;
		updateRateNote();
	});

	// ---- RGB range sliders ---------------------------------------------

	function channelElements(channel) {
		var fieldset = document.querySelector('.channel[data-channel="' + channel + '"]');
		return {
			start: fieldset.querySelector('input[data-bound="start"]'),
			end: fieldset.querySelector('input[data-bound="end"]'),
			warning: fieldset.querySelector('.warning')
		};
	}

	function renderChannel(channel) {
		var range = state.ranges[channel];
		var ui = channelElements(channel);
		ui.start.value = range.start;
		ui.end.value = range.end;
		ui.start.nextElementSibling.value = range.start;
		ui.end.nextElementSibling.value = range.end;
		ui.warning.hidden = range.start !== range.end;
	}

	function renderAllChannels() {
		CHANNELS.forEach(renderChannel);
	}

	CHANNELS.forEach(function (channel) {
		var ui = channelElements(channel);
		[ui.start, ui.end].forEach(function (input) {
			input.addEventListener('input', function () {
				var range = state.ranges[channel];
				var value = Number(input.value);
				// Keep start <= end by pushing the other handle along.
				if (input.dataset.bound === 'start') {
					range.start = value;
					range.end = Math.max(range.end, value);
				} else {
					range.end = value;
					range.start = Math.min(range.start, value);
				}
				renderChannel(channel);
			});
		});
	});

	el.defaults.addEventListener('click', function () {
		state.ranges = logic.defaultRanges();
		renderAllChannels();
	});

	// ---- Dialogs, keyboard and hint ------------------------------------

	function renderHint() {
		el.hint.innerHTML = state.paused
			? 'Paused · <kbd>Space</kbd> resume · Click to open settings'
			: DEFAULT_HINT;
	}

	el.warningDialog.addEventListener('cancel', function (event) {
		event.preventDefault(); // Esc must not skip the warning
	});

	// Browsers may still close a dialog on Esc before any user interaction,
	// so put the warning back until it is accepted.
	el.warningDialog.addEventListener('close', function () {
		if (!state.accepted) {
			el.warningDialog.showModal();
		}
	});

	el.acceptWarning.addEventListener('click', function () {
		state.accepted = true;
		el.warningDialog.close();
	});

	document.addEventListener('click', function (event) {
		if (!state.accepted || event.target.closest('dialog') || el.settingsDialog.open) {
			return;
		}
		renderAllChannels();
		updateRateNote();
		el.settingsDialog.showModal();
	});

	document.addEventListener('keydown', function (event) {
		if (event.key === 'Escape') {
			// Panic button: stop auto mode and pause mouse changes; an open dialog closes natively.
			if (state.auto) {
				stopAuto('stopped');
			}
			if (state.accepted && !state.paused) {
				state.paused = true;
				renderHint();
			}
		} else if (event.key === ' ' && !event.repeat && state.accepted && !document.querySelector('dialog[open]')) {
			event.preventDefault();
			state.paused = !state.paused;
			renderHint();
		}
	});

	renderAllChannels();
	el.warningDialog.showModal();
})();
