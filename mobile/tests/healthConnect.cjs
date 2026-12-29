// Run with node tests/healthConnect.cjs from mobile. Uses only synthetic records.
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
function load(name) {
  const output = ts.transpileModule(fs.readFileSync('src/' + name + '.ts','utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('exports',output.outputText)(exports);
  return exports;
}
const {readTotals} = load('healthConnect');
const {androidEarnings, rollingPoints, dayNumber, earnedPoints} = load('statPoints');
async function test() {
  const now = new Date(2026,2,10,15);
  const key = dayNumber(now);
  const result = {
    Steps: {COUNT_TOTAL:10000}, Distance:{DISTANCE:{inKilometers:8}},
    ActiveCaloriesBurned:{ACTIVE_CALORIES_TOTAL:{inKilocalories:600}}, SleepSession:{SLEEP_DURATION_TOTAL:27000},
  };
  const client = {
    async aggregateGroupByPeriod({recordType}) {
      return [{startTime:'2026-03-10T00:00', result:result[recordType]}];
    },
    async readRecords() {return {records:[{height:{inMeters:1.75},weight:{inKilograms:68}}]};},
  };
  const {data} = await readTotals(client, [...Object.keys(result),'Height','Weight'], now);
  assert.equal(data.heightCm,175);
  assert.equal(data.weightKg,68);
  const days = data.days;
  assert.equal(days.at(-1).sleepHours,7.5);
  const saved = androidEarnings(days,{});
  assert.equal(saved[key], Math.round(2000*(1-Math.exp(-900/8000))));
  assert.deepEqual(androidEarnings(days,saved),saved);
  assert.equal(rollingPoints(saved,key+7).points,0);
  days.at(-2).steps = 5000;
  const updated = androidEarnings(days,saved);
  assert.ok(updated[key-1]>0 && updated[key]<saved[key]);
  assert.deepEqual(androidEarnings(days,updated),updated);
  const partial = await readTotals(client,['Steps'],now);
  assert.equal(partial.data.days.at(-1).distanceKm,null);
  assert.equal(androidEarnings(partial.data.days,{})[key],earnedPoints({},key,{steps:10000,activeCalories:0,distanceKm:0,weightModifier:0}));
  assert.deepEqual(androidEarnings((await readTotals(client,['SleepSession'],now)).data.days,{}),{});
  console.log('Passed units, full score, duplicate and late sync, expiry, partial access and sleep-only cases.');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
