import { NextResponse } from "next/server";
import { z } from "zod";
import { notFound, withAdminAuth, withTeacherAuth } from "@/lib/api-error";
import { logAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nullWhenGone } from "@/lib/program-setup";
import { parseBody } from "@/lib/schemas";

const NOT_AN_ORDER = "Sort order must be a whole number.";

const templateUpdateSchema = z.object({
  entity: z.enum(["checklist", "module"], "entity must be checklist or module."),
  id: z.string("id is required.").min(1, "id is required."),
  label: z.string().trim().optional(),
  description: z.string().trim().optional(),
  category: z.string().trim().optional(),
  required: z.boolean().optional(),
  active: z.boolean().optional(),
  // An empty box means "keep its place". Number("") is 0, the top of the list.
  sortOrder: z.preprocess(
    (value) => (value === null || (typeof value === "string" && !value.trim()) ? undefined : value),
    z.coerce.number(NOT_AN_ORDER).int(NOT_AN_ORDER).optional(),
  ),
});

function isTemplateEntity(value: unknown): value is "checklist" | "module" {
  return value === "checklist" || value === "module";
}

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
  const body = await req.json();
  if (!isTemplateEntity(body.entity)) {
    return NextResponse.json({ error: "entity must be checklist or module." }, { status: 400 });
  }

  if (typeof body.label !== "string" || !body.label.trim()) {
    return NextResponse.json({ error: "Label is required." }, { status: 400 });
  }

  if (body.entity === "checklist") {
    const maxOrder = await prisma.spokesChecklistTemplate.aggregate({
      where: {
        category: typeof body.category === "string" ? body.category : "orientation",
      },
      _max: { sortOrder: true },
    });

    const template = await prisma.spokesChecklistTemplate.create({
      data: {
        label: body.label.trim(),
        description: typeof body.description === "string" && body.description.trim() ? body.description.trim() : null,
        category:
          typeof body.category === "string" && body.category.trim() ? body.category.trim() : "orientation",
        required: body.required !== false,
        active: body.active !== false,
        sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
      },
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
    data: {
      label: body.label.trim(),
      description: typeof body.description === "string" && body.description.trim() ? body.description.trim() : null,
      required: body.required !== false,
      active: body.active !== false,
      sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
    },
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
  const body = await req.json();
  if (!isTemplateEntity(body.entity)) {
    return NextResponse.json({ error: "entity must be checklist or module." }, { status: 400 });
  }
  if (typeof body.id !== "string" || !body.id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (body.entity === "checklist") {
    const template = await prisma.spokesChecklistTemplate.findUnique({
      where: { id: body.id },
      select: { id: true, label: true },
    });
    if (!template) throw notFound("SPOKES checklist item not found.");
    await prisma.spokesChecklistTemplate.delete({ where: { id: body.id } });

    await logAuditEvent({
      actorId: session.id,
      actorRole: session.role,
      action: "teacher.spokes.checklist_template.delete",
      targetType: "spokes_checklist_template",
      targetId: body.id,
      summary: `Deleted SPOKES checklist item "${template.label}".`,
    });

    return NextResponse.json({ ok: true });
  }

  const template = await prisma.spokesModuleTemplate.findUnique({
    where: { id: body.id },
    select: { id: true, label: true },
  });
  if (!template) throw notFound("SPOKES module not found.");
  await prisma.spokesModuleTemplate.delete({ where: { id: body.id } });

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "teacher.spokes.module_template.delete",
    targetType: "spokes_module_template",
    targetId: body.id,
    summary: `Deleted SPOKES module "${template.label}".`,
  });

  return NextResponse.json({ ok: true });
});
