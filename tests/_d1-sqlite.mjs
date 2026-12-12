// 테스트용 D1 대역 — node:sqlite 위에 D1 과 같은 prepare/bind/all/first/run 모양을 얹는다.
// schema.sql 을 그대로 실행하므로 스키마 문법도 함께 검사된다.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

function wrap(db) {
  return {
    prepare(sql) {
      let params = [];
      const api = {
        bind(...args) {
          params = args.map((value) => (value === undefined ? null : value));
          return api;
        },
        async all() {
          return { results: db.prepare(sql).all(...params), success: true, meta: {} };
        },
        async first() {
          const row = db.prepare(sql).get(...params);
          return row === undefined ? null : row;
        },
        async run() {
          const info = db.prepare(sql).run(...params);
          return {
            success: true,
            results: [],
            meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) },
          };
        },
      };
      return api;
    },
    // D1 의 batch() 대역 — 넘긴 문장들을 차례로 실행하고 결과를 돌려준다.
    async batch(statements) {
      const results = [];
      for (const statement of statements || []) {
        results.push(await statement.run());
      }
      return results;
    },
  };
}

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
  db.exec(schema);
  return { DB: wrap(db), db, sql: (query, ...args) => db.prepare(query).all(...args) };
}
