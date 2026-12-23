import { NextResponse } from "next/server";
import { z } from "zod";
import { notFound, withAdminAuth, withTeacherAuth } from "@/lib/api-error";
import { logAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nullWhenGone } from "@/lib/program-setup";
import { parseBody } from "@/lib/schemas";

const NOT_AN_ORDER = "Sort order must be a whole number.";

const templateEntity = z.enum(["checklist", "module"], "entity must be checklist or module.");
const templateId = z.string("id is required.").min(1, "id is required.");
// An empty box means "no choice": a new item goes last, an old one keeps its
// place. Number("") is 0, the top of the list.
const templateSortOrder = z.preprocess(
  (value) => (value === null || (typeof value === "string" && !value.trim()) ? undefined : value),
  z.coerce.number(NOT_AN_ORDER).int(NOT_AN_ORDER).optional(),
);

const templateCreateSchema = z.object({
  entity: templateEntity,
  label: z.string("Label is required.").trim().min(1, "Label is required."),
  description: z.string().trim().optional(),
  category: z.string().trim().optional(),
  required: z.boolean().default(true),
  active: z.boolean().default(true),
  sortOrder: templateSortOrder,
});

const templateDeleteSchema = z.object({ entity: templateEntity, id: templateId });

const templateUpdateSchema = z.object({
  entity: templateEntity,
  id: templateId,
  label: z.string().trim().optional(),
  description: z.string().trim().optional(),
  category: z.string().trim().optional(),
  required: z.boolean().optional(),
  active: z.boolean().optional(),
  sortOrder: templateSortOrder,
});

export const GET = withTeacherAuth(async (_session) => {
  const [checklistTemplates, moduleTemplates] = await Promise.all([
    prisma.spokesChecklistTemplate.findMany({
      orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { label: "asc" }],
    }),
    prisma.spokesModuleTemplate.findMany({
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
  ]);

  return NextResponse.json({ checklistTemplates, moduleTemplates });
});

// Every class shares these lists, so only an admin changes them. Row security
// says the same.
export const POST = withAdminAuth(async (session, req: Request) => {
  const body = await parseBody(req, templateCreateSchema);
  const data = {
    label: body.label,
    description: body.description || null,
    required: body.required,
    active: body.active,
  };

  if (body.entity === "checklist") {
    const category = body.category || "orientation";
    const maxOrder = await prisma.spokesChecklistTemplate.aggregate({
      where: { category },
      _max: { sortOrder: true },
    });

    const template = await prisma.spokesChecklistTemplate.create({
      data: { ...data, category, sortOrder: body.sortOrder ?? (maxOrder._max.sortOrder ?? -1) + 1 },
    });

    await logAuditEvent({
      actorId: session.id,
      actorRole: session.role,
      action: "teacher.spokes.checklist_template.create",
      targetType: "spokes_checklist_template",
      targetId: template.id,
      summary: `Created SPOKES checklist item "${template.label}".`,
      metadata: { category: template.category },
    });

    return NextResponse.json({ template });
  }

  const maxOrder = await prisma.spokesModuleTemplate.aggregate({
    _max: { sortOrder: true },
  });

  const template = await prisma.spokesModuleTemplate.create({
    data: { ...data, sortOrder: body.sortOrder ?? (maxOrder._max.sortOrder ?? -1) + 1 },
  });

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.spokes.module_template.create",
    targetType: "spokes_module_template",
    targetId: template.id,
    summary: `Created SPOKES module "${template.label}".`,
  });

  return NextResponse.json({ template });
});

export const PUT = withAdminAuth(async (session, req: Request) => {
  const { entity, id, label, description, category, required, active, sortOrder } = await parseBody(
    req,
    templateUpdateSchema,
  );
  // An emptied description is cleared. Anything left undefined stays as it is.
  const data = {
    label: label || undefined,
    description: description === "" ? null : description,
    required,
    active,
    sortOrder,
  };

  if (entity === "checklist") {
    const template = await nullWhenGone(
      prisma.spokesChecklistTemplate.update({
        where: { id },
        data: { ...data, category: category === "" ? "orientation" : category },
      }),
    );
    if (!template) throw notFound("SPOKES checklist item not found.");

    await logAuditEvent({
      actorId: session.id,
      actorRole: session.role,
      action: "teacher.spokes.checklist_template.update",
      targetType: "spokes_checklist_template",
      targetId: template.id,
      summary: `Updated SPOKES checklist item "${template.label}".`,
      metadata: { category: template.category },
    });

    return NextResponse.json({ template });
  }

  const template = await nullWhenGone(prisma.spokesModuleTemplate.update({ where: { id }, data }));
  if (!template) throw notFound("SPOKES module not found.");

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.spokes.module_template.update",
    targetType: "spokes_module_template",
    targetId: template.id,
    summary: `Updated SPOKES module "${template.label}".`,
  });

  return NextResponse.json({ template });
});

export const DELETE = withAdminAuth(async (session, req: Request) => {
  const { entity, id } = await parseBody(req, templateDeleteSchema);

  if (entity === "checklist") {
    const template = await prisma.spokesChecklistTemplate.findUnique({
      where: { id },
      select: { id: true, label: true },
    });
    if (!template) throw notFound("SPOKES checklist item not found.");
    await prisma.spokesChecklistTemplate.delete({ where: { id } });

    await logAuditEvent({
      actorId: session.id,
      actorRole: session.role,
      action: "teacher.spokes.checklist_template.delete",
      targetType: "spokes_checklist_template",
      targetId: id,
      summary: `Deleted SPOKES checklist item "${template.label}".`,
    });

    return NextResponse.json({ ok: true });
  }

  const template = await prisma.spokesModuleTemplate.findUnique({
    where: { id },
    select: { id: true, label: true },
  });
  if (!template) throw notFound("SPOKES module not found.");
  await prisma.spokesModuleTemplate.delete({ where: { id } });

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.spokes.module_template.delete",
    targetType: "spokes_module_template",
    targetId: id,
    summary: `Deleted SPOKES module "${template.label}".`,
  });

  return NextResponse.json({ ok: true });
});
