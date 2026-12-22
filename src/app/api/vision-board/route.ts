import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { recordVisionBoardItem } from "@/lib/progression/engine";
import { awardEvent } from "@/lib/progression/events";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { withAuth } from "@/lib/api-error";

function clampPercent(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function clampOptionalPercent(value: unknown, min: number, max: number) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return clampPercent(numeric, min, max);
}

function defaultWidthForType(type: "image" | "note" | "goal") {
  if (type === "image") return 26;
  if (type === "goal") return 22;
  return 20;
}

// GET — list all vision board items for student
export const GET = withAuth(async (session) => {
  const items = await prisma.visionBoardItem.findMany({
    where: { studentId: session.id },
    orderBy: [{ zIndex: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({ items });
});

// POST — create new item
export const POST = withAuth(async (session, req: NextRequest) => {
  const body = await req.json();
  const { type, content, fileId, goalId, posX, posY, color, pinColor } = body;

  if (!type || !["image", "note", "goal"].includes(type)) {
    return NextResponse.json({ error: "Valid type required (image, note, goal)." }, { status: 400 });
  }

  // file/goal validation and maxZ are independent — run together.
  const [file, goal, maxZ] = await Promise.all([
    fileId
      ? prisma.fileUpload.findFirst({ where: { id: fileId, studentId: session.id } })
      : Promise.resolve(null),
    goalId
      ? prisma.goal.findFirst({ where: { id: goalId, studentId: session.id } })
      : Promise.resolve(null),
    prisma.visionBoardItem.aggregate({
      where: { studentId: session.id },
      _max: { zIndex: true },
    }),
  ]);
  if (fileId && !file) return NextResponse.json({ error: "File not found." }, { status: 404 });
  if (goalId && !goal) return NextResponse.json({ error: "Goal not found." }, { status: 404 });

  // Random rotation between -3 and +3 degrees
  const rotation = Math.round((Math.random() * 6 - 3) * 10) / 10;

  const item = await prisma.visionBoardItem.create({
    data: {
      studentId: session.id,
      type,
      content: content || null,
      fileId: fileId || null,
      goalId: goalId || null,
      posX: posX ?? 30 + Math.random() * 40, // Random center-ish position
      posY: posY ?? 20 + Math.random() * 40,
      width: defaultWidthForType(type),
      color: color || (type === "note" ? "yellow" : null),
      pinColor: pinColor || "red",
      rotation,
      zIndex: (maxZ._max.zIndex ?? 0) + 1,
    },
  });

  // Record progression
  try {
    await awardEvent({
      studentId: session.id,
      eventType: type === "goal" ? "visionboard_goal_link" : "visionboard_pin",
      sourceType: "vision_board",
      sourceId: item.id,
      xp: type === "goal" ? 15 : 10,
      mutate: (state) => recordVisionBoardItem(state, type === "goal" ? "goal_link" : "pin"),
      rethrowOnFailure: false,
    });
  } catch (err) {
    logger.error("Failed to record vision board progression", { error: errorForLog(err) });
  }

  return NextResponse.json({ item });
});

// PUT — update item (position, content, color)
export const PUT = withAuth(async (session, req: NextRequest) => {
  const body = await req.json();
  const { id, posX, posY, width, rotation, zIndex, content, color, pinColor } = body;

  if (!id) return NextResponse.json({ error: "Item ID required." }, { status: 400 });

  // Verify ownership
  const existing = await prisma.visionBoardItem.findFirst({
    where: { id, studentId: session.id },
  });
  if (!existing) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  const updated = await prisma.visionBoardItem.update({
    where: { id },
    data: {
      ...(posX !== undefined ? { posX: clampOptionalPercent(posX, 0, 100) } : {}),
      ...(posY !== undefined ? { posY: clampOptionalPercent(posY, 0, 90) } : {}),
      ...(width !== undefined ? { width: clampOptionalPercent(width, 14, 42) } : {}),
      ...(rotation !== undefined ? { rotation } : {}),
      ...(zIndex !== undefined ? { zIndex } : {}),
      ...(content !== undefined ? { content } : {}),
      ...(color !== undefined ? { color } : {}),
      ...(pinColor !== undefined ? { pinColor } : {}),
    },
  });

  return NextResponse.json({ item: updated });
});

// DELETE — remove item
export const DELETE = withAuth(async (session, req: NextRequest) => {
  const body = await req.json();
  const { id } = body;

  if (!id) return NextResponse.json({ error: "Item ID required." }, { status: 400 });

  // Verify ownership
  const existing = await prisma.visionBoardItem.findFirst({
    where: { id, studentId: session.id },
  });
  if (!existing) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  await prisma.visionBoardItem.delete({ where: { id } });

  return NextResponse.json({ ok: true });
});
