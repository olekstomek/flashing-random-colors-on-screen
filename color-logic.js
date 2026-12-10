/*
 * Pure logic, without DOM access, so it can be unit tested in Node.
 * Loaded in the browser as a classic script (works from file:// too)
 * and exposed as window.ColorLogic; in Node it is exported via module.exports.
 */
(function (root) {
	'use strict';

	var CHANNEL_MIN = 0;
	var CHANNEL_MAX = 255;

	// WCAG 2.3.1: no more than three flashes in any one second.
	// 334 ms between changes keeps any 1 s window at 3 changes or fewer.
	var SAFE_MIN_INTERVAL_MS = 334;

	// Touch screens have no Esc or Space: holding a finger still acts as the panic button.
	var LONG_PRESS_MS = 600;
	var LONG_PRESS_MOVE_TOLERANCE_PX = 10;

	// Limits of the auto mode fields. Longer than an hour: tick Infinite.
	var DURATION_MIN_S = 1;
	var DURATION_MAX_S = 3600;
	// Without safe mode: at most 100 changes per second; screens rarely refresh faster anyway.
	var RATE_MIN_MS = 10;
	var RATE_MAX_MS = 60000;
	var DEFAULT_TIMING = Object.freeze({ durationS: 9, infinite: false, rateMs: 500 });

	var DEFAULT_RANGE = Object.freeze({ start: CHANNEL_MIN, end: CHANNEL_MAX });

	function defaultRanges() {
		return {
			red: { start: CHANNEL_MIN, end: CHANNEL_MAX },
			green: { start: CHANNEL_MIN, end: CHANNEL_MAX },
			blue: { start: CHANNEL_MIN, end: CHANNEL_MAX }
		};
	}

	/**
	 * Uniformly distributed integer in [min, max], both inclusive.
	 * (Math.round(random * (max - min)) + min gave the edge values half the chance.)
	 */
	function randomInt(min, max, random) {
		var rnd = random || Math.random;
		var lo = Math.min(min, max);
		var hi = Math.max(min, max);
		return Math.floor(rnd() * (hi - lo + 1)) + lo;
	}

	function randomColor(ranges, random) {
		return [
			randomInt(ranges.red.start, ranges.red.end, random),
			randomInt(ranges.green.start, ranges.green.end, random),
			randomInt(ranges.blue.start, ranges.blue.end, random)
		];
	}

	function toCssRgb(rgb) {
		return 'rgb(' + rgb.join(', ') + ')';
	}

	function toHex(rgb) {
		return '#' + rgb.map(function (v) {
			return v.toString(16).padStart(2, '0');
		}).join('');
	}

	/**
	 * Parses a form value into a positive integer.
	 * Returns null for empty, non-numeric, fractional, zero or negative input.
	 */
	function parsePositiveInt(value) {
		var text = String(value).trim();
		if (text === '') {
			return null;
		}
		var number = Number(text); // also accepts '1e3', which type=number inputs allow
		return Number.isSafeInteger(number) && number >= 1 ? number : null;
	}

	/** Keeps only the digits of what was typed or pasted: no sign, decimal point or exponent. */
	function digitsOnly(value) {
		return String(value).replace(/\D+/g, '');
	}

	/**
	 * Checks one whole number field against [min, max].
	 * Returns { value } or { error } with a message for the user.
	 */
	function checkWholeNumber(text, min, max, unit, messages) {
		var trimmed = String(text).trim();
		var number = Number(trimmed);
		if (trimmed === '' || Number.isNaN(number)) {
			return { error: 'Enter a whole number of ' + unit + '.' };
		}
		if (number > max) {
			return { error: messages.tooBig };
		}
		if (number < min) {
			return { error: messages.tooSmall };
		}
		if (!Number.isInteger(number)) {
			return { error: 'Enter a whole number of ' + unit + '.' };
		}
		return { value: number };
	}

	/**
	 * Validates the auto mode fields together, because what is allowed depends on the configuration:
	 * the duration does not matter when Infinite is ticked, safe mode raises the minimum rate,
	 * and a rate not shorter than the duration would give a single color.
	 * input: { duration, rate } as typed, { infinite, safeMode } as booleans.
	 * Returns { valid, durationS, infinite, rateMs, errors: { duration, rate } } (null when fine).
	 */
	function validateTiming(input) {
		var errors = { duration: null, rate: null };
		var durationS = null;
		if (!input.infinite) {
			var duration = checkWholeNumber(input.duration, DURATION_MIN_S, DURATION_MAX_S, 'seconds', {
				tooBig: 'At most ' + DURATION_MAX_S + ' s (1 hour). For longer, tick Infinite.',
				tooSmall: 'At least ' + DURATION_MIN_S + ' s.'
			});
			errors.duration = duration.error || null;
			durationS = duration.error ? null : duration.value;
		}

		var minRate = input.safeMode ? SAFE_MIN_INTERVAL_MS : RATE_MIN_MS;
		var rate = checkWholeNumber(input.rate, minRate, RATE_MAX_MS, 'milliseconds', {
			tooBig: 'At most ' + RATE_MAX_MS + ' ms (1 change per minute).',
			tooSmall: input.safeMode
				? 'Safe mode needs at least ' + SAFE_MIN_INTERVAL_MS + ' ms (max 3 changes per second).'
				: 'At least ' + RATE_MIN_MS + ' ms.'
		});
		var rateMs = rate.error ? null : rate.value;
		errors.rate = rate.error || null;
		if (rateMs !== null && durationS !== null && rateMs >= durationS * 1000) {
			errors.rate = 'Must be shorter than the duration (' + durationS * 1000 +
				' ms), otherwise the color changes only once.';
			rateMs = null;
		}

		return {
			valid: !errors.duration && !errors.rate,
			durationS: durationS,
			infinite: Boolean(input.infinite),
			rateMs: rateMs,
			errors: errors
		};
	}

	/** Interval actually used: in safe mode never faster than 3 changes per second. */
	function effectiveIntervalMs(requestedMs, safeMode) {
		return safeMode ? Math.max(requestedMs, SAFE_MIN_INTERVAL_MS) : requestedMs;
	}

	/**
	 * Throttle as a pure decision: may we change the color at `now`,
	 * given the time of the last change? `lastChangeAt` null means "never".
	 */
	function canChange(now, lastChangeAt, intervalMs) {
		return lastChangeAt === null || now - lastChangeAt >= intervalMs;
	}

	/**
	 * Time to store as "last change" after a change at `now`.
	 * Without drift compensation it is simply `now`: every gap is at least `intervalMs`,
	 * which safe mode relies on. With compensation the schedule advances by exactly
	 * `intervalMs`, so frame rounding does not stretch the requested rate
	 * (unless we fell behind by a whole interval, then it restarts from `now`).
	 */
	function nextLastChange(previous, now, intervalMs, compensateDrift) {
		if (!compensateDrift || previous === null || now - previous >= 2 * intervalMs) {
			return now;
		}
		return previous + intervalMs;
	}

	/** How many changes per second an interval gives, rounded to one decimal place. */
	function changesPerSecond(intervalMs) {
		return Math.round(10000 / intervalMs) / 10;
	}

	/** Auto mode length in ms; an infinite run lasts until the user stops it. */
	function autoDurationMs(durationS, infinite) {
		return infinite ? Infinity : durationS * 1000;
	}

	/** A press stays a long-press candidate only while the finger stays (almost) in place. */
	function isStillInPlace(startX, startY, x, y) {
		var dx = x - startX;
		var dy = y - startY;
		return dx * dx + dy * dy <= LONG_PRESS_MOVE_TOLERANCE_PX * LONG_PRESS_MOVE_TOLERANCE_PX;
	}

	/**
	 * What a long press does: when running it works like Esc (stop auto mode, pause everything),
	 * when paused it works like Space (resume).
	 */
	function longPressAction(paused) {
		return paused ? 'resume' : 'stop';
	}

	var api = {
		CHANNEL_MIN: CHANNEL_MIN,
		CHANNEL_MAX: CHANNEL_MAX,
		SAFE_MIN_INTERVAL_MS: SAFE_MIN_INTERVAL_MS,
		LONG_PRESS_MS: LONG_PRESS_MS,
		LONG_PRESS_MOVE_TOLERANCE_PX: LONG_PRESS_MOVE_TOLERANCE_PX,
		DURATION_MIN_S: DURATION_MIN_S,
		DURATION_MAX_S: DURATION_MAX_S,
		RATE_MIN_MS: RATE_MIN_MS,
		RATE_MAX_MS: RATE_MAX_MS,
		DEFAULT_TIMING: DEFAULT_TIMING,
		DEFAULT_RANGE: DEFAULT_RANGE,
		defaultRanges: defaultRanges,
		randomInt: randomInt,
		randomColor: randomColor,
		toCssRgb: toCssRgb,
		toHex: toHex,
		parsePositiveInt: parsePositiveInt,
		digitsOnly: digitsOnly,
		validateTiming: validateTiming,
		effectiveIntervalMs: effectiveIntervalMs,
		canChange: canChange,
		nextLastChange: nextLastChange,
		changesPerSecond: changesPerSecond,
		autoDurationMs: autoDurationMs,
		isStillInPlace: isStillInPlace,
		longPressAction: longPressAction
	};

	if (typeof module !== 'undefined' && module.exports) {
		module.exports = api;
	} else {
		root.ColorLogic = api;
	}
})(this);
