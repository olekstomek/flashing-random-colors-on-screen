'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../color-logic.js');

// Deterministic "random" source returning the given values in order.
function sequence(...values) {
	let i = 0;
	return () => values[i++ % values.length];
}

test('randomInt covers the whole range uniformly, edges included', () => {
	const counts = [0, 0, 0];
	const steps = 300;
	for (let k = 0; k < steps; k++) {
		counts[logic.randomInt(0, 2, () => k / steps)]++;
	}
	assert.deepEqual(counts, [100, 100, 100]);
});

test('randomInt never leaves the range', () => {
	assert.equal(logic.randomInt(10, 20, () => 0), 10);
	assert.equal(logic.randomInt(10, 20, () => 0.999999), 20);
	assert.equal(logic.randomInt(7, 7, Math.random), 7);
});

test('randomInt tolerates swapped bounds', () => {
	assert.equal(logic.randomInt(20, 10, () => 0), 10);
});

test('randomColor uses a separate range for every channel', () => {
	const ranges = {
		red: { start: 255, end: 255 },
		green: { start: 0, end: 0 },
		blue: { start: 100, end: 200 }
	};
	assert.deepEqual(logic.randomColor(ranges, sequence(0.5)), [255, 0, 150]);
});

test('defaultRanges returns a fresh, full range object every time', () => {
	const a = logic.defaultRanges();
	a.red.start = 100;
	assert.deepEqual(logic.defaultRanges().red, { start: 0, end: 255 });
});

test('toCssRgb and toHex format colors', () => {
	assert.equal(logic.toCssRgb([1, 2, 3]), 'rgb(1, 2, 3)');
	assert.equal(logic.toHex([255, 0, 16]), '#ff0010');
});

test('parsePositiveInt accepts only positive whole numbers', () => {
	assert.equal(logic.parsePositiveInt('30'), 30);
	assert.equal(logic.parsePositiveInt(' 9 '), 9);
	assert.equal(logic.parsePositiveInt('1e3'), 1000);
	for (const bad of ['', ' ', '0', '-5', '1.5', 'abc', 'Infinity', '1e400']) {
		assert.equal(logic.parsePositiveInt(bad), null, `"${bad}" should be rejected`);
	}
});

test('safe mode never allows more than 3 changes per second', () => {
	assert.equal(logic.effectiveIntervalMs(30, true), logic.SAFE_MIN_INTERVAL_MS);
	assert.equal(logic.effectiveIntervalMs(1000, true), 1000);
	assert.equal(logic.effectiveIntervalMs(30, false), 30);

	// Simulate a 60 fps loop for 10 s asking for a change every frame.
	const interval = logic.effectiveIntervalMs(1, true);
	const changes = [];
	let last = null;
	for (let t = 0; t <= 10000; t += 1000 / 60) {
		if (logic.canChange(t, last, interval)) {
			changes.push(t);
			last = t;
		}
	}
	for (const start of changes) {
		const inWindow = changes.filter((t) => t >= start && t < start + 1000).length;
		assert.ok(inWindow <= 3, `${inWindow} changes in the second starting at ${start} ms`);
	}
});

test('canChange allows the very first change immediately', () => {
	assert.equal(logic.canChange(0, null, 334), true);
	assert.equal(logic.canChange(100, 0, 334), false);
	assert.equal(logic.canChange(334, 0, 334), true);
});

// Runs a ~60 Hz loop (59.94 Hz, a common real refresh rate) for `durationMs`
// and returns the times of color changes.
function simulate(intervalMs, compensateDrift, durationMs) {
	const frameMs = 1000 / 59.94;
	const changes = [];
	let last = null;
	for (let frame = 0; frame * frameMs < durationMs; frame++) {
		const now = frame * frameMs;
		if (logic.canChange(now, last, intervalMs)) {
			changes.push(now);
			last = logic.nextLastChange(last, now, intervalMs, compensateDrift);
		}
	}
	return changes;
}

test('drift compensation keeps the requested rate despite frame rounding', () => {
	// 50 ms at ~60 Hz: 3 frames are 50.05 ms, so without compensation it works here,
	// but 40 ms needs 2.4 frames and every gap rounds up to 3 frames (50 ms).
	assert.equal(simulate(40, false, 1000).length, 20);
	assert.equal(simulate(40, true, 1000).length, 25);
});

test('drift compensation restarts after falling behind by a whole interval', () => {
	assert.equal(logic.nextLastChange(0, 1000, 100, true), 1000);
	assert.equal(logic.nextLastChange(null, 5, 100, true), 5);
	assert.equal(logic.nextLastChange(0, 110, 100, true), 100);
	assert.equal(logic.nextLastChange(0, 110, 100, false), 110);
});

test('long press: small finger jitter still counts as holding in place', () => {
	const tol = logic.LONG_PRESS_MOVE_TOLERANCE_PX;
	assert.equal(logic.isStillInPlace(100, 100, 100, 100), true);
	assert.equal(logic.isStillInPlace(100, 100, 100 + tol, 100), true);
	assert.equal(logic.isStillInPlace(100, 100, 106, 108), true); // distance 10
	assert.equal(logic.isStillInPlace(100, 100, 108, 108), false); // distance ~11.3
	assert.equal(logic.isStillInPlace(100, 100, 100, 100 - tol - 1), false);
});

test('long press stops when running and resumes when paused', () => {
	assert.equal(logic.longPressAction(false), 'stop');
	assert.equal(logic.longPressAction(true), 'resume');
});

test('changesPerSecond shows the speed of an interval', () => {
	assert.equal(logic.changesPerSecond(500), 2);
	assert.equal(logic.changesPerSecond(30), 33.3);
	assert.equal(logic.changesPerSecond(logic.SAFE_MIN_INTERVAL_MS), 3);
	assert.equal(logic.changesPerSecond(3000), 0.3);
});

test('autoDurationMs supports an infinite run', () => {
	assert.equal(logic.autoDurationMs(9, false), 9000);
	assert.equal(logic.autoDurationMs(null, true), Infinity);
	assert.ok(1e12 < logic.autoDurationMs(1, true), 'an infinite run never reaches its end');
});

function timing(overrides) {
	return logic.validateTiming(Object.assign({ duration: '9', rate: '500', infinite: false, safeMode: true }, overrides));
}

test('validateTiming accepts the defaults', () => {
	const result = timing({});
	assert.equal(result.valid, true);
	assert.equal(result.durationS, 9);
	assert.equal(result.rateMs, 500);
	assert.deepEqual(result.errors, { duration: null, rate: null });
});

test('validateTiming rejects huge values with a limit message, not a generic one', () => {
	const result = timing({ duration: '9999449e999', rate: '14e87494' });
	assert.equal(result.valid, false);
	assert.match(result.errors.duration, /At most 3600 s/);
	assert.match(result.errors.rate, /At most 60000 ms/);
});

test('validateTiming rejects negative, zero, empty and fractional values', () => {
	assert.match(timing({ duration: '-100' }).errors.duration, /At least 1 s/);
	assert.match(timing({ duration: '0' }).errors.duration, /At least 1 s/);
	assert.match(timing({ duration: '' }).errors.duration, /whole number of seconds/);
	assert.match(timing({ duration: '1.5' }).errors.duration, /whole number of seconds/);
	assert.match(timing({ rate: '-10', safeMode: false }).errors.rate, /At least 10 ms/);
	assert.match(timing({ rate: 'abc' }).errors.rate, /whole number of milliseconds/);
});

test('validateTiming: safe mode raises the minimum rate to 334 ms', () => {
	assert.match(timing({ rate: '333' }).errors.rate, /Safe mode needs at least 334 ms/);
	assert.equal(timing({ rate: '334' }).valid, true);
	assert.equal(timing({ rate: '100', safeMode: false }).valid, true);
});

test('validateTiming: the rate must be shorter than the duration', () => {
	assert.match(timing({ duration: '1', rate: '1000', safeMode: false }).errors.rate, /shorter than the duration \(1000 ms\)/);
	assert.equal(timing({ duration: '1', rate: '999', safeMode: false }).valid, true);
});

test('validateTiming ignores the duration when Infinite is ticked', () => {
	const result = timing({ infinite: true, duration: '-5', rate: '60000' });
	assert.equal(result.valid, true);
	assert.equal(result.durationS, null);
	assert.equal(result.errors.duration, null);
});

test('digitsOnly drops signs, decimal points and exponents', () => {
	assert.equal(logic.digitsOnly('-100'), '100');
	assert.equal(logic.digitsOnly('1e3'), '13');
	assert.equal(logic.digitsOnly(' 2,5 '), '25');
});
