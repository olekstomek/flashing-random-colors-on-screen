(function () {
	'use strict';

	var logic = window.ColorLogic;
	var CHANNELS = ['red', 'green', 'blue'];

	// Saved settings are what the page uses. The settings dialog edits a draft
	// (draftRanges and the form fields) that only Save applies; Close discards it.
	var state = {
		ranges: logic.defaultRanges(),
		timing: { durationS: logic.DEFAULT_TIMING.durationS, infinite: logic.DEFAULT_TIMING.infinite, rateMs: logic.DEFAULT_TIMING.rateMs },
		accepted: false,      // nothing flashes until the warning is accepted
		paused: false,
		safeMode: true,
		lastChangeAt: null,   // shared by mouse and auto mode, so together they respect the limit
		lastRealChangeAt: null, // when the color really changed; safe mode is checked against this
		auto: null            // { startedAt, durationMs, rateMs, frameId, secondsLeft }
	};
	var draftRanges = cloneRanges(state.ranges);

	function cloneRanges(ranges) {
		var copy = {};
		CHANNELS.forEach(function (channel) {
			copy[channel] = { start: ranges[channel].start, end: ranges[channel].end };
		});
		return copy;
	}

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
		durationError: document.getElementById('durationError'),
		rateError: document.getElementById('rateError'),
		rateNote: document.getElementById('rateNote'),
		dirtyNote: document.getElementById('dirtyNote'),
		settingsForm: document.getElementById('settingsForm'),
		save: document.getElementById('saveSettings'),
		close: document.getElementById('closeSettings'),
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
		var elapsed = Math.max(0, now - auto.startedAt); // the first frame time can precede startedAt
		if (elapsed >= auto.durationMs) {
			stopAuto('finished');
			return;
		}
		// Safe mode is read on every frame, so toggling it applies immediately.
		// The rate limit uses performance.now(), the same clock as the mouse handler: the frame time
		// `now` is a bit earlier, and mixing the two could squeeze 4 changes into just under 1 s.
		tryChangeColor('automate background', logic.effectiveIntervalMs(auto.rateMs, state.safeMode), performance.now(), !state.safeMode);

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
		// A run that ends on its own while the settings hold unsaved edits keeps the switch ticked,
		// so Save starts a new run with those edits instead of dropping them.
		var keepDraft = reason === 'finished' && el.settingsDialog.open && isDirty(readTimingDraft());
		cancelAuto();
		if (!keepDraft) {
			el.auto.checked = false;
		}
		el.autoStatus.textContent = reason ? '(' + reason + ')' : '';
		refreshForm();
	}

	// ---- Form: live validation of the draft ----------------------------

	function readTimingDraft() {
		return logic.validateTiming({
			duration: el.duration.value,
			infinite: el.infinite.checked,
			rate: el.rate.value,
			safeMode: el.safeMode.checked
		});
	}

	function showFieldError(input, errorEl, message) {
		input.setAttribute('aria-invalid', String(Boolean(message)));
		errorEl.textContent = message || '';
		errorEl.hidden = !message;
	}

	function rangesEqual(a, b) {
		return CHANNELS.every(function (channel) {
			return a[channel].start === b[channel].start && a[channel].end === b[channel].end;
		});
	}

	/** True when the form differs from what is saved and running. Numbers are compared parsed, so '0500' equals 500. */
	function isDirty(timing) {
		var saved = state.timing;
		var durationChanged = !timing.infinite && timing.durationS !== saved.durationS;
		return !rangesEqual(draftRanges, state.ranges) ||
			el.safeMode.checked !== state.safeMode ||
			el.auto.checked !== Boolean(state.auto) ||
			el.infinite.checked !== saved.infinite ||
			durationChanged ||
			timing.rateMs !== saved.rateMs;
	}

	/** Runs on every change in the form, also while auto mode runs. */
	function refreshForm() {
		var timing = readTimingDraft();
		showFieldError(el.duration, el.durationError, timing.errors.duration);
		showFieldError(el.rate, el.rateError, timing.errors.rate);
		el.speedNote.textContent = timing.rateMs === null
			? ''
			: '= ' + logic.changesPerSecond(timing.rateMs) +
				(logic.changesPerSecond(timing.rateMs) === 1 ? ' change' : ' changes') + ' per second';
		el.save.disabled = !timing.valid;
		el.dirtyNote.hidden = !isDirty(timing);
		return timing;
	}

	/** Fills the form from the saved settings: on opening the dialog, which drops any old draft. */
	function loadForm() {
		draftRanges = cloneRanges(state.ranges);
		renderAllChannels();
		el.safeMode.checked = state.safeMode;
		el.auto.checked = Boolean(state.auto);
		if (!state.auto) {
			el.autoStatus.textContent = ''; // drop an old "(finished)" or "(stopped)"
		}
		el.infinite.checked = state.timing.infinite;
		el.duration.disabled = state.timing.infinite;
		el.duration.value = String(state.timing.durationS);
		el.rate.value = String(state.timing.rateMs);
		el.rateNote.hidden = true;
		refreshForm();
	}

	function saveForm() {
		var timing = refreshForm();
		if (!timing.valid) {
			return false;
		}
		state.ranges = cloneRanges(draftRanges);
		state.safeMode = el.safeMode.checked;
		var previous = state.timing;
		state.timing = {
			// The duration field keeps its last value while Infinite is ticked.
			durationS: timing.infinite ? previous.durationS : timing.durationS,
			infinite: timing.infinite,
			rateMs: timing.rateMs
		};
		var durationMs = logic.autoDurationMs(state.timing.durationS, state.timing.infinite);
		if (!el.auto.checked) {
			if (state.auto) {
				stopAuto('stopped');
			}
		} else if (!state.auto) {
			// Starting auto mode means "show me colors": a Space pause would hide them all.
			resume();
			startAuto(durationMs, state.timing.rateMs);
		} else {
			state.auto.rateMs = state.timing.rateMs;
			// A new duration restarts the countdown from now, as before.
			if (previous.infinite !== state.timing.infinite || previous.durationS !== state.timing.durationS) {
				state.auto.startedAt = performance.now();
				state.auto.durationMs = durationMs;
				state.auto.secondsLeft = null; // refresh the status on the next frame
			}
		}
		return true;
	}

	// Text fields instead of type=number: those accept '-', 'e' and '9999e999' and then report an empty value.
	[el.duration, el.rate].forEach(function (input) {
		input.addEventListener('input', function () {
			var value = input.value;
			var digits = logic.digitsOnly(value);
			if (digits !== value) {
				// Keep the caret where it was, minus the characters dropped before it.
				var caret = logic.digitsOnly(value.slice(0, input.selectionStart)).length;
				input.value = digits;
				input.setSelectionRange(caret, caret);
			}
			el.rateNote.hidden = true;
			refreshForm();
		});
	});

	el.infinite.addEventListener('change', function () {
		el.duration.disabled = el.infinite.checked;
		refreshForm();
	});

	el.auto.addEventListener('change', refreshForm);

	el.settingsForm.addEventListener('submit', function (event) {
		event.preventDefault(); // Enter in a field also lands here
		if (saveForm()) {
			el.settingsDialog.close('save');
		}
	});

	el.close.addEventListener('click', function () {
		el.settingsDialog.close('close');
	});

	// ---- Safe mode -----------------------------------------------------

	// Built into the page instead of window.confirm(), which sandboxed frames refuse.
	el.safeMode.addEventListener('change', function () {
		if (el.safeMode.checked) {
			turnSafeModeOn();
			return;
		}
		el.safeMode.checked = true; // stays on until the user confirms
		el.unsafeDialog.returnValue = '';
		el.unsafeDialog.showModal();
	});

	el.unsafeDialog.addEventListener('close', function () {
		// Turning safe mode off is part of the draft: it applies only after Save.
		el.safeMode.checked = el.unsafeDialog.returnValue !== 'off';
		refreshForm();
	});

	/**
	 * Turning safe mode on is about safety, so it applies at once, without Save, and Close keeps it.
	 * A rate that safe mode does not allow is raised to its minimum, saved and in the form.
	 */
	function turnSafeModeOn() {
		state.safeMode = true;
		var min = logic.SAFE_MIN_INTERVAL_MS;
		if (state.timing.rateMs < min) {
			state.timing.rateMs = min;
			if (state.auto) {
				state.auto.rateMs = min;
			}
		}
		var typed = Number(el.rate.value);
		if (el.rate.value !== '' && typed < min) {
			el.rate.value = String(min);
			el.rateNote.textContent = 'Safe mode is on: the rate was raised to ' + min + ' ms (max 3 changes per second).';
			el.rateNote.hidden = false;
		}
		refreshForm();
	}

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
		var range = draftRanges[channel];
		var ui = channelElements(channel);
		renderSlider(ui.start, range.start);
		renderSlider(ui.end, range.end);
		ui.warning.hidden = range.start !== range.end;
	}

	/** Sets the slider, the value on its right, the value in its thumb and the filled part of the track. */
	function renderSlider(input, value) {
		var label = input.closest('label');
		input.value = value;
		label.querySelector('output').value = value;
		label.querySelector('.thumb-value').textContent = value;
		var min = Number(input.min);
		input.parentNode.style.setProperty('--pos', String((value - min) / (Number(input.max) - min)));
	}

	function renderAllChannels() {
		CHANNELS.forEach(renderChannel);
	}

	CHANNELS.forEach(function (channel) {
		var ui = channelElements(channel);
		[ui.start, ui.end].forEach(function (input) {
			input.addEventListener('input', function () {
				var range = draftRanges[channel];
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
				refreshForm();
			});
			// While the thumb is held (mouse or finger) it grows, pulses and shows the value;
			// the value on the right comes back on release.
			input.addEventListener('pointerdown', function (event) {
				if (event.button !== 0) {
					return; // a right click opens the context menu, it is not a drag
				}
				endSliderDrag();
				draggedLabel = input.closest('label');
				draggedPointerId = event.pointerId;
				draggedLabel.classList.add('is-dragging');
			});
			// Only this slider's own release or focus loss ends its drag: pressing a slider
			// first blurs the previously focused one, which must not end the new drag.
			['change', 'blur'].forEach(function (type) {
				input.addEventListener(type, function () {
					if (draggedLabel && draggedLabel.contains(input)) {
						endSliderDrag();
					}
				});
			});
		});
	});

	var draggedLabel = null;
	var draggedPointerId = null;

	function endSliderDrag() {
		if (draggedLabel) {
			draggedLabel.classList.remove('is-dragging');
			draggedLabel = null;
			draggedPointerId = null;
		}
	}

	// Release can happen outside the slider, so listen on the whole document. Only the pointer that
	// started the drag ends it: a second finger lifting elsewhere must not. pointercancel comes when
	// the browser takes the touch over, e.g. a vertical swipe that scrolls the dialog.
	['pointerup', 'pointercancel'].forEach(function (type) {
		document.addEventListener(type, function (event) {
			if (event.pointerId === draggedPointerId) {
				endSliderDrag();
			}
		});
	});

	/** Puts the defaults into the form; like any change there, they apply after Save. */
	el.defaults.addEventListener('click', function () {
		draftRanges = logic.defaultRanges();
		renderAllChannels();
		el.infinite.checked = logic.DEFAULT_TIMING.infinite;
		el.duration.disabled = el.infinite.checked;
		el.duration.value = String(logic.DEFAULT_TIMING.durationS);
		el.rate.value = String(logic.DEFAULT_TIMING.rateMs);
		el.rateNote.hidden = true;
		if (!el.safeMode.checked) {
			el.safeMode.checked = true;
			turnSafeModeOn();
		}
		refreshForm();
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

	function openSettings() {
		loadForm();
		el.settingsDialog.showModal();
	}

	document.addEventListener('click', function (event) {
		if (suppressNextClick) {
			suppressNextClick = false;
			return;
		}
		if (!state.accepted || event.target.closest('dialog') || el.settingsDialog.open) {
			return;
		}
		openSettings();
	});

	document.addEventListener('keydown', function (event) {
		if (event.key === 'Escape') {
			// Panic button; an open dialog closes natively.
			stopAll();
		} else if (event.key === 'Enter' && !event.repeat && state.accepted && !document.querySelector('dialog[open]')) {
			// Without a mouse there is nothing to click: Enter opens the settings.
			event.preventDefault();
			openSettings();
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
	loadForm();
	el.warningDialog.showModal();
})();
