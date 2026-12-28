import { prisma } from "@/lib/db";

/**
 * Writes for the Program Setup lists every class shares. Callers admit admins
 * only. Row security refuses an instructor's delete of a step or requirement,
 * but allows one of their own students' records of it, so those records must
 * never go in a write that can commit without the rest.
 */

/** The edited row, or null when someone has already deleted it. */
export async function nullWhenGone<Row>(edit: Promise<Row>): Promise<Row | null> {
  try {
    return await edit;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "P2025") return null;
    throw error;
  }
}

/**
 * Deletes an orientation step, or returns null when it is already gone. The
 * foreign key removes each student's progress on it in the same statement.
 */
export async function deleteOrientationItem(id: string): Promise<{ label: string } | null> {
  const item = await prisma.orientationItem.findUnique({ where: { id }, select: { label: true } });
  if (!item) return null;
  await prisma.orientationItem.delete({ where: { id } });
  return item;
}

/**
 * Deletes a certification requirement with every student's record of it, or
 * returns null when it is already gone. The foreign key is RESTRICT, so the
 * records go first. They hold instructor sign-offs, and a refused delete
 * rolls them back.
 */
export async function deleteCertTemplate(id: string): Promise<{ label: string; certType: string } | null> {
  return prisma.$transaction(async (tx) => {
    const template = await tx.certTemplate.findUnique({ where: { id }, select: { label: true, certType: true } });
    if (!template) return null;
    await tx.certRequirement.deleteMany({ where: { templateId: id } });
    await tx.certTemplate.delete({ where: { id } });
    return template;
  });
}
