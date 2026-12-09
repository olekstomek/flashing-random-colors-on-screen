(function () {
	'use strict';

	var logic = window.ColorLogic;
	var CHANNELS = ['red', 'green', 'blue'];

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
		infinite: document.getElementById('infiniteDuration'),
		speedNote: document.getElementById('speedNote'),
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

	function startAuto(durationMs, rateMs) {
		cancelAuto();
		state.auto = {
			startedAt: performance.now(),
			durationMs: durationMs,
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

		if (auto.durationMs === Infinity) {
			if (auto.secondsLeft !== Infinity) {
				auto.secondsLeft = Infinity;
				el.autoStatus.textContent = '(running until stopped)';
			}
		} else {
			var secondsLeft = Math.ceil((auto.durationMs - elapsed) / 1000);
			if (secondsLeft !== auto.secondsLeft) {
				auto.secondsLeft = secondsLeft;
				el.autoStatus.textContent = '(running, ' + secondsLeft + ' s left)';
			}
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
		startAuto(logic.autoDurationMs(settings.durationS, settings.infinite), settings.rateMs);
	});

	// ---- Form validation -----------------------------------------------

	function readTimingSettings() {
		var infinite = el.infinite.checked;
		var durationS = infinite ? null : logic.parsePositiveInt(el.duration.value);
		var rateMs = logic.parsePositiveInt(el.rate.value);
		var durationInvalid = !infinite && durationS === null;
		el.duration.setAttribute('aria-invalid', String(durationInvalid));
		el.rate.setAttribute('aria-invalid', String(rateMs === null));
		if (durationInvalid || rateMs === null) {
			el.formError.textContent = 'Duration and rate must be whole numbers greater than 0.';
			el.formError.hidden = false;
			return null;
		}
		el.formError.hidden = true;
		return { durationS: durationS, infinite: infinite, rateMs: rateMs };
	}

	/** Speed readout under the rate, and the safe mode note when the rate is limited. */
	function updateRateNote() {
		var rateMs = logic.parsePositiveInt(el.rate.value);
		var limited = state.safeMode && rateMs !== null && rateMs < logic.SAFE_MIN_INTERVAL_MS;
		el.speedNote.textContent = rateMs === null
			? ''
			: '= ' + logic.changesPerSecond(rateMs) +
				(logic.changesPerSecond(rateMs) === 1 ? ' change' : ' changes') + ' per second';
		el.rateNote.hidden = !limited;
		el.rateNote.textContent = limited
			? 'Safe mode: the color will change at most every ' + logic.SAFE_MIN_INTERVAL_MS +
				' ms (' + logic.changesPerSecond(logic.SAFE_MIN_INTERVAL_MS) + ' per second).'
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
		// The speed can change while auto mode runs (safe mode still caps it on every frame).
		var rateMs = logic.parsePositiveInt(el.rate.value);
		if (state.auto && rateMs !== null) {
			state.auto.rateMs = rateMs;
		}
	});
	/**
	 * Duration options can change while auto mode runs, like the rate:
	 * the countdown restarts from now with the new length (or runs until stopped).
	 */
	function applyDurationLive() {
		if (!state.auto) {
			return;
		}
		var infinite = el.infinite.checked;
		var durationS = logic.parsePositiveInt(el.duration.value);
		if (!infinite && durationS === null) {
			return; // keep the current run until the input is valid again
		}
		state.auto.startedAt = performance.now();
		state.auto.durationMs = logic.autoDurationMs(durationS, infinite);
		state.auto.secondsLeft = null; // refresh the status on the next frame
	}

	el.duration.addEventListener('input', function () {
		clearFormError();
		applyDurationLive();
	});

	el.infinite.addEventListener('change', function () {
		el.duration.disabled = el.infinite.checked;
		clearFormError();
		applyDurationLive();
	});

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
		el.hint.classList.toggle('is-paused', state.paused);
	}

	/** Esc and the long press while running: stop auto mode and pause every color change. */
	function stopAll() {
		if (state.auto) {
			stopAuto('stopped');
		}
		if (state.accepted && !state.paused) {
			state.paused = true;
			renderHint();
		}
	}

	function resume() {
		state.paused = false;
		renderHint();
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
		if (suppressNextClick) {
			suppressNextClick = false;
			return;
		}
		if (!state.accepted || event.target.closest('dialog') || el.settingsDialog.open) {
			return;
		}
		renderAllChannels();
		updateRateNote();
		el.settingsDialog.showModal();
	});

	document.addEventListener('keydown', function (event) {
		if (event.key === 'Escape') {
			// Panic button; an open dialog closes natively.
			stopAll();
		} else if (event.key === ' ' && !event.repeat && state.accepted && !document.querySelector('dialog[open]')) {
			event.preventDefault();
			if (state.paused) {
				resume();
			} else {
				state.paused = true;
				renderHint();
			}
		}
	});

	// ---- Touch: holding a finger still is the panic button --------------

	var press = null; // { pointerId, x, y, timer }
	var suppressNextClick = false;
	var lastPointerType = 'mouse';

	/**
	 * A press on the dimmed area around an open dialog (its ::backdrop) is reported on the dialog itself.
	 * It still counts as the panic gesture: Esc works with the settings open, so holding a finger should too.
	 */
	function isOnBackdrop(event) {
		var dialog = event.target;
		if (dialog.tagName !== 'DIALOG') {
			return false;
		}
		var rect = dialog.getBoundingClientRect();
		return event.clientX < rect.left || event.clientX > rect.right ||
			event.clientY < rect.top || event.clientY > rect.bottom;
	}

	function isInsideDialog(event) {
		return Boolean(event.target.closest('dialog')) && !isOnBackdrop(event);
	}

	function cancelPress() {
		if (press) {
			clearTimeout(press.timer);
			press = null;
		}
	}

	document.addEventListener('pointerdown', function (event) {
		cancelPress();
		// Not every browser sends a click after a long press, so the flag lives only until the next press.
		suppressNextClick = false;
		lastPointerType = event.pointerType;
		if (event.pointerType === 'mouse' || !state.accepted || isInsideDialog(event)) {
			return;
		}
		press = {
			pointerId: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			timer: setTimeout(function () {
				press = null;
				suppressNextClick = true; // lifting the finger must not open the settings
				if (logic.longPressAction(state.paused) === 'resume') {
					resume();
				} else {
					stopAll();
				}
				if (navigator.vibrate) {
					navigator.vibrate(40);
				}
			}, logic.LONG_PRESS_MS)
		};
	});

	document.addEventListener('pointermove', function (event) {
		if (press && event.pointerId === press.pointerId &&
				!logic.isStillInPlace(press.x, press.y, event.clientX, event.clientY)) {
			cancelPress();
		}
	});

	['pointerup', 'pointercancel'].forEach(function (type) {
		document.addEventListener(type, function (event) {
			if (press && event.pointerId === press.pointerId) {
				cancelPress();
			}
		});
	});

	// Some mobile browsers open a context menu on a long press. A right click with a mouse keeps its menu.
	document.addEventListener('contextmenu', function (event) {
		if (lastPointerType !== 'mouse' && !isInsideDialog(event)) {
			event.preventDefault();
		}
	});

	// Browsers (Firefox) may restore checkbox states after a reload: start from a consistent form.
	el.auto.checked = false;
	el.duration.disabled = el.infinite.checked;

	renderAllChannels();
	el.warningDialog.showModal();
})();
