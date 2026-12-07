import mysql from "mysql2/promise";
const email=process.env.APEX_LINK_EMAIL?.trim().toLowerCase();
if (!email) process.exit(0);
const db=await mysql.createConnection(process.env.DATABASE_URL);
try {
 await db.beginTransaction();
 const [rows]=await db.execute("SELECT m.id,m.email,m.orgId FROM members m JOIN placements p ON p.memberId=m.id AND p.orgId=m.orgId JOIN organizations o ON o.id=m.orgId WHERE o.code=? AND m.firstName=? AND p.level=0 AND p.isLocked=1 FOR UPDATE",["SPARTA-NATION","Curtis"]);
 if(rows.length!==1 || (rows[0].email && rows[0].email.toLowerCase()!==email)) throw Error("Apex identity mismatch");
 const [duplicates]=await db.execute("SELECT id FROM members WHERE orgId=? AND LOWER(email)=? AND id<>?",[rows[0].orgId,email,rows[0].id]);
 if(duplicates.length) throw Error("Duplicate member email");
 await db.execute("UPDATE members SET email=? WHERE id=?",[email,rows[0].id]);
 await db.commit();
 console.log("APEX EMAIL LINK VERIFIED");
} catch(e){await db.rollback();throw e;} finally {await db.end();}
