
import mysql from "mysql2/promise";
const payload = JSON.parse(process.env.ORGANIZATION_IMPORT_JSON || "null");
if (!payload || !Array.isArray(payload.contacts) || payload.contacts.length !== payload.expectedContacts || typeof payload.ownerEmail !== "string" || typeof payload.organizationName !== "string" || typeof payload.organizationCode !== "string" || typeof payload.apexName !== "string") throw new Error("Invalid import payload");
const url = new URL(process.env.DATABASE_URL);
if (!url.hostname.endsWith(".railway.internal")) throw new Error("Expected private Railway database");
const db = await mysql.createConnection(process.env.DATABASE_URL);
let step = "owner";
try {
 await db.beginTransaction();
 const [owners] = await db.execute("SELECT id FROM users WHERE LOWER(email)=LOWER(?) AND role=? AND loginMethod=? FOR UPDATE", [payload.ownerEmail,"admin","google"]);
 if (owners.length !== 1) throw new Error("Administrator account not uniquely found");
 const owner = owners[0].id;
 step = "organization";
 const [existing] = await db.execute("SELECT id, ownerUserId FROM organizations WHERE LOWER(name)=LOWER(?) OR code=? FOR UPDATE", [payload.organizationName,payload.organizationCode]);
 if (existing.length > 1 || (existing.length===1 && existing[0].ownerUserId !== owner)) throw new Error("Unexpected existing stack ownership");
 let orgId = existing[0]?.id;
 if (!orgId) {
   const [result] = await db.execute("INSERT INTO organizations (name,code,description,matrixWidth,matrixDepth,blueprintCode,ownerUserId) VALUES (?,?,?,?,?,?,?)",[payload.organizationName,payload.organizationCode,payload.organizationName+" member network",3,5,"3X5-STANDARD",owner]);
   orgId = result.insertId;
 }
 step = "apex";
 const [apex] = await db.execute("SELECT p.memberId,m.firstName,m.lastName FROM placements p JOIN members m ON m.id=p.memberId WHERE p.orgId=? AND p.level=0",[orgId]);
 if (apex.length > 1 || (apex.length===1 && apex[0].firstName !== payload.apexName)) throw new Error("Existing unrelated apex");
 let curtisId=apex[0]?.memberId;
 if (!curtisId) {
   const [existingCurtis]=await db.execute("SELECT id FROM members WHERE orgId=? AND firstName=? AND lastName=?",[orgId,payload.apexName,""]);
   if (existingCurtis.length>1) throw new Error("Duplicate apex member");
   curtisId=existingCurtis[0]?.id;
   if(!curtisId){
     const [r]=await db.execute("INSERT INTO members (orgId,firstName,lastName,email,rank,personalVolume,status,notes) VALUES (?,?,?,?,?,?,?,?)",[orgId,payload.apexName,"","","Crown Director",0,"active","Apex designated by the organization administrator. Surname and contact details pending confirmation."]);
     curtisId=r.insertId;
   }
   await db.execute("INSERT INTO placements (orgId,memberId,parentId,level,positionIndex,slotCoordinate,isLocked,notes) VALUES (?,?,?,?,?,?,?,?)",[orgId,curtisId,null,0,0,"LEVEL 0 - APEX",true,"Designated apex"]);
 }
 step = "members";
 let added=0;
 for(const [first,last,label,email=""] of payload.contacts) {
   const [match]=await db.execute("SELECT id FROM members WHERE orgId=? AND ((firstName=? AND lastName=?) OR (?<>'' AND LOWER(email)=LOWER(?))) LIMIT 1",[orgId,first,last,email,email]);
   if(!match.length){
     await db.execute("INSERT INTO members (orgId,firstName,lastName,email,rank,personalVolume,status,notes) VALUES (?,?,?,?,?,?,?,?)",[orgId,first,last,email,"Associate",0,"pending","Imported from supplied WhatsApp list. Original contact label: "+label+". Contact information and placement pending confirmation."]);
     added++;
   }
 }
 step="verify";
 const [[counts]]=await db.execute("SELECT COUNT(*) AS total, SUM(status='pending') AS pending FROM members WHERE orgId=?",[orgId]);
 const [[positions]]=await db.execute("SELECT COUNT(*) AS total, SUM(level=0 AND isLocked=1) AS apex FROM placements WHERE orgId=?",[orgId]);
 if(Number(counts.total)!==payload.expectedContacts+1 || Number(counts.pending)!==payload.expectedContacts || Number(positions.total)!==1 || Number(positions.apex)!==1) throw new Error("Unexpected counts; transaction rolled back");
 if(added>0) await db.execute("INSERT INTO activity_logs (orgId,user,action,type) VALUES (?,?,?,?)",[orgId,"Administrator","Created organization roster with designated apex and pending contacts","member_import"]);
 await db.commit();
 console.log("ORGANIZATION IMPORT VERIFIED: organization "+orgId+"; members "+counts.total+"; pending "+counts.pending+"; locked apex "+positions.apex+"; added "+added);
} catch(err) {
 await db.rollback();
 console.error("ORGANIZATION IMPORT FAILED at "+step+": "+(err.code || (err.message?.includes("Administrator account")?"owner not found":"validation failed")));
 process.exitCode=1;
} finally {await db.end();}
