/**
 * FS10: which orientation approvals the layout-audit teacher cleanup may
 * delete. That script runs against DATABASE_URL, which can be production, so
 * it deletes only the approvals OF its candidate accounts. An approval a
 * candidate GAVE to a student who stays is that student's access: deleting it
 * clears the mirror and locks the student again. Those are counted, and
 * --apply is refused while any exist (the approver cannot be deleted while
 * one names them anyway).
 */

/**
 * @param {{ orientationApproval: { count: (args: { where: object }) => Promise<number> } }} prisma
 * @param {string[]} candidateIds
 */
export async function planApprovalCleanup(prisma, candidateIds) {
  const deleteWhere = { studentId: { in: candidateIds } };
  const [ownCount, givenToOthersCount] = await Promise.all([
    prisma.orientationApproval.count({ where: deleteWhere }),
    prisma.orientationApproval.count({
      where: { approvedById: { in: candidateIds }, studentId: { notIn: candidateIds } },
    }),
  ]);
  return { deleteWhere, ownCount, givenToOthersCount };
}

/** The reason --apply must not run, or null when it may. */
export function applyRefusal(plan) {
  if (plan.givenToOthersCount === 0) return null;
  return (
    `Refusing --apply: these accounts approved orientation for ${plan.givenToOthersCount} student(s) who are not being deleted. ` +
    "Deleting the approvals would lock those students out again. An instructor must approve those students again first, or keep the account."
  );
}
