const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../views/raspis-test.html'), 'utf8');
const start = source.indexOf('  // Keep the displayed rows alphabetical');
const end = source.indexOf('  if (isMobileLike() && mobileControlsOpen)', start);
const sortRows = source.slice(start, end);
const clone = value => JSON.parse(JSON.stringify(value));
const tables = ['tvorba-tbl', 'rozpis-tbl', 'public-rozpis-tbl', 'pozadavky-tbl'];
const names = [
  'Antipin Dmitrii', 'Augustin Patrik', 'Ben Messaoud Ayoub', 'Baidiuk Dmytrii',
  'Bartošková Mína', 'Bendos Elizaveta', 'Beránek Stanislav', 'Bernat Luboš',
  'z Dvořák Karel'
];

function fixture({ownId = null, hotelFilter = false} = {}) {
  const state = {
    staff: names.map((name, index) => ({name, userId: index + 10, login: index === 2 ? 'BEN' : 'LOGIN' + index})),
    schedule: Object.fromEntries(names.map((_, index) => [index + '_0', 'SHIFT' + index])),
    requirements: {'2_1':'x','4_0':'z'}, extras: {2:[{val:3.5,note:'Ruční hodiny'}]},
    reqMeta: {'2_1':{timestamp:123,userId:12}},
    reqNotes: {BEN:{note:'Měsíční PR',staffIndex:2}},
    monthlyData: {'2026-12':{schedule:{'2_0':'M','4_1':'I'}}},
    fondHpp:157.5, fondZpp:94.5, portalCustomData:{12:{noteP:'Ponechat'}}
  };
  const tbodyById = new Map(tables.map(id => {
    const body = {
      rows: state.staff.map((person,index) => ({dataset:{si:String(index)}, login:person.login, cell:state.schedule[index+'_0']})),
      querySelectorAll() { return this.rows; },
      appendChild(fragment) { this.rows = [...fragment.rows]; }
    };
    return [id,body];
  }));
  const context = vm.createContext({
    state, filterHotels: new Set(hotelFilter ? ['M'] : []),
    scheduleTableIds: () => tables,
    isCurrentUserStaff: person => person.userId === ownId,
    rowFilterRank: si => si === 5 ? 0 : 1,
    document: {
      getElementById: id => ({querySelector: () => tbodyById.get(id)}),
      createDocumentFragment: () => ({rows:[],appendChild(row) {this.rows.push(row);}})
    }
  });
  return {state,tbodyById,run() {vm.runInContext(sortRows,context);}};
}

test('renamed BEN displays between Bartoskova and Bendos in every schedule, preserving row identities and saved values', () => {
  const f = fixture();
  const before = clone(f.state);
  f.run();
  const expected = [10,11,13,14,12,15,16,17,18];
  for (const body of f.tbodyById.values()) {
    assert.deepEqual(body.rows.map(row => f.state.staff[Number(row.dataset.si)].userId),expected);
    for (const row of body.rows) {
      assert.equal(row.login,f.state.staff[Number(row.dataset.si)].login);
      assert.equal(row.cell,f.state.schedule[row.dataset.si+'_0']);
    }
  }
  assert.deepEqual(f.state,before);
  f.run();
  assert.deepEqual(f.state,before);
});

test('alphabetical display follows a second rename and retains own-row and hotel-filter priorities', () => {
  const f = fixture({ownId:16,hotelFilter:true});
  f.run();
  for (const [id,body] of f.tbodyById) {
    const logins=body.rows.map(row=>f.state.staff[Number(row.dataset.si)].userId);
    if (id === 'public-rozpis-tbl' || id === 'pozadavky-tbl') assert.equal(logins.shift(),16);
    assert.equal(logins.shift(),15);
    assert.deepEqual(logins,[10,11,13,14,12,...(id === 'public-rozpis-tbl' || id === 'pozadavky-tbl' ? [] : [16]),17,18]);
  }
  const plain = fixture();
  plain.state.staff[2].name='Žák Ayoub';
  const before=clone(plain.state);
  plain.run();
  for (const body of plain.tbodyById.values()) assert.equal(body.rows.at(-1).login,'BEN');
  assert.deepEqual(plain.state,before);
});
