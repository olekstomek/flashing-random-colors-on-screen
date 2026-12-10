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
		DEFAULT_RANGE: DEFAULT_RANGE,
		defaultRanges: defaultRanges,
		randomInt: randomInt,
		randomColor: randomColor,
		toCssRgb: toCssRgb,
		toHex: toHex,
		parsePositiveInt: parsePositiveInt,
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
