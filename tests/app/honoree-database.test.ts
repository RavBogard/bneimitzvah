import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import * as s from "../../src/server/db/index";
import { honoreeFixture } from "./honoree-fixture";
import { material } from "../../src/server/honoree/recipient-material";
import { randomBytes } from "node:crypto";
test("runtime has FORCE tenant RLS, monotonic column-only counters, immutable receipts and no rights approval",async()=>{
  const f=await honoreeFixture();
  try{
    await f.issue();
    const rights=await f.client.query<{relname:string;relrowsecurity:boolean;relforcerowsecurity:boolean;del:boolean}>("select relname,relrowsecurity,relforcerowsecurity,has_table_privilege('portal_runtime',oid,'DELETE') del from pg_class where relname in ('honoree_reading_epoch','honoree_group_epoch','honoree_link','honoree_operation','honoree_material_release') order by relname");
    expect(rights.rows).toHaveLength(5);for(const row of rights.rows)expect(row).toMatchObject({relrowsecurity:true,relforcerowsecurity:true,del:false});
    expect((await f.client.query("select has_column_privilege('portal_runtime','honoree_reading_epoch','epoch','UPDATE') epoch,has_column_privilege('portal_runtime','honoree_reading_epoch','student_id','UPDATE') identity,has_table_privilege('portal_runtime','honoree_operation','UPDATE') receipt,has_table_privilege('portal_runtime','honoree_material_release','INSERT') approval,has_column_privilege('portal_runtime','honoree_material_release','state','UPDATE') lifecycle")).rows).toEqual([{epoch:true,identity:false,receipt:false,approval:false,lifecycle:false}]);
    await f.client.exec("set app.tenant_id='other'");
    expect(await f.db.select().from(s.honoreeLink)).toHaveLength(0);expect(await f.db.select().from(s.honoreeOperation)).toHaveLength(0);expect(await f.db.select().from(s.honoreeReadingEpoch)).toHaveLength(0);
    await expect(f.client.exec("insert into honoree_reading_epoch(tenant_id,student_id) select 'crc',id from student limit 1")).rejects.toBeDefined();
  }finally{await f.client.close();}
});
test("SQL and projection agree on credit controls; SQL refuses forged expiry/context/epochs and guardian attribution",async()=>{
  const f=await honoreeFixture();
  try{
    const issued=await f.issue(), [row]=await f.owner(()=>f.db.select().from(s.honoreeLink));
    for(const credit of ["Synthetic notice","Synthetic\nnotice","Synthetic\tnotice","Synthetic\u0085notice","Synthetic\u0001notice","Synthetic\u007fnotice"]){
      let accepted=true;try{material({version:"synthetic",before:[{he:"Synthetic",en:"Synthetic"}],after:[{he:"Synthetic",en:"Synthetic"}],credits:[credit]});}catch{accepted=false;}
      expect((await f.client.query<{valid:boolean}>("select portal_honoree_notices_valid($1::jsonb) valid",[JSON.stringify([credit])])).rows[0].valid).toBe(accepted);
    }
    await f.honoree.mutate(f.req(),f.selected,await f.honoreeIntent("revoke",issued.id));
    for(const change of [{expiresAt:new Date(row.expiresAt.getTime()+1000)},{contextHash:"0".repeat(64)},{readingEpoch:row.readingEpoch+1n},{groupEpoch:row.groupEpoch+1n},{guardianId:f.guardians[1].id}])
      await expect(f.owner(()=>f.db.insert(s.honoreeLink).values({...row,id:randomBytes(16).toString("base64url"),revokedAt:null,...change}))).rejects.toBeDefined();
  }finally{await f.client.close();}
});
