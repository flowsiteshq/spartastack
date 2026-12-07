import mysql from "mysql2/promise";
const email=process.env.APEX_LINK_EMAIL?.trim().toLowerCase();
if(!email) process.exit(0);
const db=await mysql.createConnection(process.env.DATABASE_URL);
try {
 await db.beginTransaction();
 const [rows]=await db.execute("SELECT n.id,o.ownerUserId FROM network_memberships n JOIN members m ON m.id=n.memberId AND m.orgId=n.orgId JOIN organizations o ON o.id=n.orgId JOIN users u ON u.id=n.userId JOIN placements p ON p.memberId=m.id AND p.orgId=o.id WHERE o.code=? AND m.firstName=? AND p.level=0 AND p.isLocked=1 AND LOWER(m.email)=? AND LOWER(u.email)=? AND u.loginMethod=? AND n.status=? FOR UPDATE",["SPARTA-NATION","Curtis",email,email,"google","active"]);
 if(rows.length!==1) throw Error("Expected one active verified apex membership");
 await db.execute("UPDATE network_memberships SET accessLevel=?,approvedByUserId=?,approvedAt=CURRENT_TIMESTAMP WHERE id=?",["full",rows[0].ownerUserId,rows[0].id]);
 const [check]=await db.execute("SELECT accessLevel FROM network_memberships WHERE id=?",[rows[0].id]);
 if(check[0]?.accessLevel!=="full") throw Error("Verification failed");
 await db.commit(); console.log("APEX FULL NETWORK VISIBILITY VERIFIED");
} catch(e){await db.rollback();throw e;} finally {await db.end();}
