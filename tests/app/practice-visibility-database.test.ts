import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";

// Release 1.9 N23, migration 0052 (numbered after production's 0051; journal idx 51): the mark column on verse_self_check, its
// trigger, the reader function, three security-barrier views and one SELECT policy on course_progress. Existing rows are unchanged.
const TAG = "0052_practice_visibility";

test("a changed mark with a source is stamped by the server, an unknown source is refused, and the practice views expose only their listed columns", async () => {
  const client = await migratedPglite();
  try {
    const member = randomUUID(), student = randomUUID(), assignment = randomUUID();
    await client.query("insert into \"user\"(id,name,email,email_verified) values('mark-admin','Synthetic admin',$1,true)", [["mark-admin", "example.test"].join("@")]);
    await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','mark-admin')", [member]);
    await client.query("insert into student(id,tenant_id,first_name,last_name,ceremony_date,parent_email) values($1,'crc','Synthetic','Existing','2027-01-02',$2)", [student, ["parent", "example.test"].join("@")]);
    await client.query("insert into assignment(id,tenant_id,student_id,kind,basis,ref,status,revision,set_by_membership_id) values($1,'crc',$2,'torah','custom','Genesis 1:1','confirmed',1,$3)", [assignment, student, member]);
    await client.query("insert into verse_self_check(tenant_id,student_id,assignment_id,verse_ref,state,version) values('crc',$1,$2,'Genesis 1:1','got-it',1)", [student, assignment]);
    await client.query("insert into course_progress(tenant_id,membership_id,user_id,progress) values('crc',$1,'mark-admin',$2::jsonb)", [member, JSON.stringify({ schema: "learn-progress/v1", lessons: {}, cards: {} })]);
    // An existing mark keeps no source and no instant: it was made before 0052 recorded them.
    expect((await client.query("select source_mode, marked_at from verse_self_check")).rows).toEqual([{ source_mode: null, marked_at: null }]);
    // A changed state with a source is stamped by the server; a source without its instant, or an unknown source, is refused.
    await client.query("update verse_self_check set state='working', version=2, source_mode='student'");
    expect((await client.query<{ ok: boolean }>("select marked_at is not null as ok from verse_self_check")).rows).toEqual([{ ok: true }]);
    await expect(client.query("update verse_self_check set state='got-it', version=3, source_mode='parent'")).rejects.toThrow();

    const columns = await client.query<{ table_name: string; column_name: string }>("select table_name, column_name from information_schema.columns where table_name like 'practice_visibility_%' order by table_name, ordinal_position");
    expect(columns.rows.map(c => `${c.table_name}.${c.column_name}`)).toEqual([
      "practice_visibility_learn.tenant_id", "practice_visibility_learn.student_id", "practice_visibility_learn.lessons", "practice_visibility_learn.boxes",
      "practice_visibility_marks.tenant_id", "practice_visibility_marks.student_id", "practice_visibility_marks.assignment_id", "practice_visibility_marks.verse_ref", "practice_visibility_marks.state", "practice_visibility_marks.source_mode", "practice_visibility_marks.marked_day",
      "practice_visibility_opened.tenant_id", "practice_visibility_opened.student_id", "practice_visibility_opened.practice_day", "practice_visibility_opened.kind", "practice_visibility_opened.assignment_id", "practice_visibility_opened.verse_ref"]);
    // What the views select, as the database holds them (was read from the migrations' text): never a receipt time, an action,
    // a count, a mark's instant or a lesson's due or done dates. The Learn view gives lesson ids and card boxes only.
    const definitions = await client.query<{ relname: string; def: string }>("select relname, pg_get_viewdef(oid) as def from pg_class where relkind='v' and relname like 'practice_visibility_%' order by 1");
    expect(definitions.rows).toHaveLength(3);
    for (const view of definitions.rows) {
      const select = view.def.slice(view.def.indexOf("SELECT"), view.def.indexOf("FROM"));
      expect(select, view.relname).not.toMatch(/received_at|\.action|count\(|marked_at\b(?! AT TIME ZONE)|due|done/i);
      expect(view.def, view.relname).not.toMatch(/->\s*'(due|done)'/);
    }
    const learn = definitions.rows.find(view => view.relname === "practice_visibility_learn")!.def;
    expect(learn).toMatch(/jsonb_object_keys\(\(?l\.document -> 'lessons'::text\)?\)/);
    expect(learn).toMatch(/card\.value -> 'box'::text/);
  } finally { await client.close(); }
});
