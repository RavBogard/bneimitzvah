import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { portalRoutesFixture } from "./portal-routes-fixture";
import * as s from "../../src/server/db/index";
const citation = { id: "a", ref: "Invented 1", indexTitle: "Invented", category: "Commentary", labels: { en: null, he: null } };
test("schema rejects missing predecessor, role/actor mismatch and all update/delete while granting only tenant-scoped SELECT/INSERT",async()=>{
 const f=await portalRoutesFixture();try{
 const row=await f.owner(async()=>{const [a]=await f.db.insert(s.assignment).values({tenantId:"crc",studentId:f.students[0].id,kind:"torah",basis:"custom",ref:"Genesis 1:1",status:"confirmed",setByMembershipId:f.adminMember.id}).returning();
 return {tenantId:"crc",studentId:f.students[0].id,assignmentId:a.id,assignmentRevision:1,verseRef:"Genesis 1:1",version:1,baseVersion:0,previousVersion:null,citations:[citation],actorUserId:f.identities.admin.id,actorMembershipId:f.adminMember.id,roleGrantId:f.adminGrant.id,role:"admin" as const,mode:"admin" as const,mutationId:randomUUID(),requestDigest:"a".repeat(64)};});
 await f.owner(async()=>{await f.db.insert(s.verseSourceAssignment).values(row);});
 for(const bad of [{...row,version:2,baseVersion:1,previousVersion:null},{...row,version:3,baseVersion:2,previousVersion:2},{...row,actorMembershipId:f.multiMember.id},{...row,mode:"parent" as const}])await expect(f.owner(async()=>{await f.db.insert(s.verseSourceAssignment).values({...bad,mutationId:randomUUID()});})).rejects.toBeDefined();
 await expect(f.client.exec("update verse_source_assignment set request_digest=request_digest")).rejects.toBeDefined();await expect(f.client.exec("delete from verse_source_assignment")).rejects.toBeDefined();
 const rights=await f.client.query<{sel:boolean;ins:boolean;upd:boolean;del:boolean;force:boolean;rls:boolean}>("select has_table_privilege('portal_runtime','verse_source_assignment','SELECT') sel,has_table_privilege('portal_runtime','verse_source_assignment','INSERT') ins,has_table_privilege('portal_runtime','verse_source_assignment','UPDATE') upd,has_table_privilege('portal_runtime','verse_source_assignment','DELETE') del,relforcerowsecurity force,relrowsecurity rls from pg_class where relname='verse_source_assignment'");expect(rights.rows).toEqual([{sel:true,ins:true,upd:false,del:false,force:true,rls:true}]);
 }finally{await f.client.close();}
});
