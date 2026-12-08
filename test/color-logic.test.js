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
	for (const bad of ['', '0', '-5', '1.5', 'abc', '1e3', 'Infinity']) {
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
