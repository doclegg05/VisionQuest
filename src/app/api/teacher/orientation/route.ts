import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { notFound, withAdminAuth, withTeacherAuth } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { logAuditEvent } from "@/lib/audit";
import { deleteOrientationItem, nullWhenGone } from "@/lib/program-setup";
import { MAX_LENGTHS } from "@/lib/validation";
import { parseBody } from "@/lib/schemas";

const orientationItemCreateSchema = z.object({
  label: z.string().min(1, "label is required").max(MAX_LENGTHS.label),
  description: z.string().max(MAX_LENGTHS.description).nullish(),
  required: z.boolean().optional(),
});

const orientationItemUpdateSchema = z.object({
  id: z.string().cuid("Invalid orientation item ID."),
  label: z.string().min(1).max(MAX_LENGTHS.label).optional(),
  description: z.string().max(MAX_LENGTHS.description).nullish(),
  required: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

const orientationItemDeleteSchema = z.object({
  id: z.string().cuid("Invalid orientation item ID."),
});

// GET — list all orientation items (teacher view)
export const GET = withTeacherAuth(async (_session) => {
  const items = await prisma.orientationItem.findMany({
    orderBy: { sortOrder: "asc" },
  });

  return NextResponse.json({ items });
});

// Every class shares this list, so only an admin changes it. Row security says
// the same.

// POST — create a new orientation item
export const POST = withAdminAuth(async (session, req: Request) => {
  const { label, description, required } = await parseBody(req, orientationItemCreateSchema);

  const maxOrder = await prisma.orientationItem.aggregate({ _max: { sortOrder: true } });
  const sortOrder = (maxOrder._max.sortOrder ?? -1) + 1;

  const item = await prisma.orientationItem.create({
    data: { label, description: description || null, required: required ?? true, sortOrder },
  });

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.orientation.create",
    targetType: "orientation_item",
    targetId: item.id,
    summary: `Created orientation item "${item.label}".`,
  });

  return NextResponse.json({ item });
});

// PUT — update an orientation item
export const PUT = withAdminAuth(async (session, req: Request) => {
  const { id, label, description, required, sortOrder } = await parseBody(
    req,
    orientationItemUpdateSchema,
  );

  const data: Prisma.OrientationItemUpdateInput = {};
  if (label !== undefined) data.label = label;
  if (description !== undefined) data.description = description;
  if (required !== undefined) data.required = required;
  if (sortOrder !== undefined) data.sortOrder = sortOrder;

  const item = await nullWhenGone(prisma.orientationItem.update({ where: { id }, data }));
  if (!item) throw notFound("Orientation item not found.");

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.orientation.update",
    targetType: "orientation_item",
    targetId: item.id,
    summary: `Updated orientation item "${item.label}".`,
  });

  return NextResponse.json({ item });
});

// DELETE — remove an orientation item
export const DELETE = withAdminAuth(async (session, req: Request) => {
  const { id } = await parseBody(req, orientationItemDeleteSchema);

  const item = await deleteOrientationItem(id);
  if (!item) throw notFound("Orientation item not found.");

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.orientation.delete",
    targetType: "orientation_item",
    targetId: id,
    summary: `Deleted orientation item "${item.label}".`,
  });

  return NextResponse.json({ ok: true });
});
