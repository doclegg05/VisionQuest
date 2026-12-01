import { NextResponse } from "next/server";
import { withRegistry } from "@/lib/registry/middleware";
import { recordStudentView } from "@/lib/audit";
import { orientationApprovalAccess } from "@/lib/orientation-approval";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import { getWorkProfile } from "@/lib/connect/work-profile";
import { prisma } from "@/lib/db";
import {
  buildGoalEvidenceEntries,
  buildGoalReviewQueue,
  serializeGoalEvidenceEntries,
  serializeGoalReviewQueue,
} from "@/lib/goal-evidence";
import { buildGoalPlanEntries } from "@/lib/goal-plan";
import { serializeGoalPlanEntries, toGoalResourceLinkView } from "@/lib/goal-resource-links";
import { parseState } from "@/lib/progression/engine";
import { FORMS } from "@/lib/spokes/forms";
import { parseAndNormalizeStoredNationalClusters } from "@/lib/spokes/national-clusters";
import { normalizeProgramType } from "@/lib/program-type";
import { buildReadinessSnapshot } from "@/lib/teacher/readiness-snapshot";

// GET — individual student detail for teacher view
export const GET = withRegistry("admin.student_detail", async (session, _req, ctx, _tool) => {
  const { id } = await ctx.params;
  const managedStudent = await assertStaffCanManageStudent(session, id);
  const studentId = managedStudent.id;
  // FS10: the approve route's own rule, so the screen offers the button only
  // to someone the route will not refuse.
  const approvalAccess = await orientationApprovalAccess(session, studentId);

  // Read-access audit (sampled to 1/day per surface inside recordStudentView).
  // This surface includes conversation summaries, so it covers those reads too.
  // recordStudentView never throws; awaiting costs one indexed query at most.
  await recordStudentView({
    actorId: session.id,
    actorRole: session.role,
    targetStudentId: studentId,
    surface: "student_detail",
  });

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      studentId: true,
      displayName: true,
      email: true,
      isActive: true,
      createdAt: true,
      classEnrollments: {
        select: {
          enrolledAt: true,
          status: true,
          class: { select: { programType: true } },
        },
        orderBy: { enrolledAt: "desc" },
      },
      progression: { select: { state: true } },
      goals: {
        select: {
          id: true,
          level: true,
          content: true,
          status: true,
          parentId: true,
          pathwayId: true,
          createdAt: true,
          pathway: {
            select: { id: true, label: true, active: true },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      goalResourceLinks: {
        select: {
          id: true,
          goalId: true,
          resourceType: true,
          resourceId: true,
          title: true,
          description: true,
          url: true,
          linkType: true,
          status: true,
          dueAt: true,
          notes: true,
          assignedById: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "asc" },
      },
      orientationProgress: {
        select: {
          itemId: true,
          completed: true,
          completedAt: true,
          verificationStatus: true,
          verifiedAt: true,
        },
      },
      // FS10: who approved orientation and when, or which backfill, seed or
      // demo path recorded it (approvedBy is null for those).
      orientationApproval: {
        select: { approvedAt: true, source: true, approvedBy: { select: { displayName: true } } },
      },
      certifications: {
        select: {
          id: true,
          certType: true,
          status: true,
          startedAt: true,
          completedAt: true,
          // P1-4: cert-level verification state for the Verify control.
          verificationStatus: true,
          verifiedAt: true,
          requirements: {
            select: {
              id: true,
              templateId: true,
              completed: true,
              completedAt: true,
              verifiedBy: true,
              verifiedAt: true,
              fileId: true,
              notes: true,
            },
          },
        },
      },
      publicCredentialPage: {
        select: {
          isPublic: true,
          slug: true,
          headline: true,
          updatedAt: true,
        },
      },
      formSubmissions: {
        select: {
          id: true,
          formId: true,
          fileId: true,
          signatureFileId: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          reviewedAt: true,
          notes: true,
        },
        orderBy: { updatedAt: "desc" },
      },
      portfolioItems: {
        select: {
          id: true,
          title: true,
          type: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
      applications: {
        select: {
          id: true,
          opportunityId: true,
          status: true,
          updatedAt: true,
          appliedAt: true,
          // Feeds the per-application Verify action on the Progress tab.
          verificationStatus: true,
          opportunity: {
            select: {
              id: true,
              title: true,
              company: true,
              type: true,
              deadline: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      },
      eventRegistrations: {
        select: {
          id: true,
          eventId: true,
          status: true,
          registeredAt: true,
          updatedAt: true,
          event: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              location: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      },
      resumeData: { select: { id: true, data: true } },
      files: {
        select: {
          id: true,
          filename: true,
          category: true,
          uploadedAt: true,
        },
        orderBy: { uploadedAt: "desc" },
      },
      appointments: {
        select: {
          id: true,
          title: true,
          description: true,
          startsAt: true,
          endsAt: true,
          status: true,
          locationType: true,
          locationLabel: true,
          meetingUrl: true,
          notes: true,
          followUpRequired: true,
          advisor: {
            select: {
              displayName: true,
            },
          },
        },
        orderBy: { startsAt: "asc" },
      },
      assignedTasks: {
        select: {
          id: true,
          title: true,
          description: true,
          dueAt: true,
          status: true,
          priority: true,
          completedAt: true,
          createdAt: true,
          appointmentId: true,
          createdBy: {
            select: {
              displayName: true,
            },
          },
        },
        orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
      },
      caseNotes: {
        select: {
          id: true,
          category: true,
          body: true,
          visibility: true,
          createdAt: true,
          author: {
            select: {
              displayName: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      alerts: {
        where: { status: "open" },
        select: {
          id: true,
          type: true,
          severity: true,
          title: true,
          summary: true,
          sourceType: true,
          sourceId: true,
          detectedAt: true,
        },
        orderBy: { detectedAt: "desc" },
      },
      conversations: {
        select: {
          id: true,
          module: true,
          stage: true,
          title: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { messages: true } },
          messages: {
            select: { role: true, content: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
        orderBy: { updatedAt: "desc" },
      },
      careerDiscovery: {
        select: {
          status: true,
          interests: true,
          strengths: true,
          subjects: true,
          problems: true,
          values: true,
          circumstances: true,
          topClusters: true,
          clusterScores: true,
          sageSummary: true,
          riasecScores: true,
          hollandCode: true,
          nationalClusters: true,
          transferableSkills: true,
          workValues: true,
          assessmentSummary: true,
          completedAt: true,
        },
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  // Get orientation items for context
  const formFileIds = [
    ...student.formSubmissions.map((s) => s.fileId),
    ...student.formSubmissions.map((s) => s.signatureFileId).filter(Boolean),
  ].filter(Boolean) as string[];
  const [orientationItems, certTemplates, formFiles, workProfile] = await Promise.all([
    prisma.orientationItem.findMany({
      orderBy: { sortOrder: "asc" },
    }),
    prisma.certTemplate.findMany({
      where: { certType: "ready-to-work" },
      orderBy: { sortOrder: "asc" },
    }),
    // Scoped by owner as well as by id, matching the sibling route
    // (teacher/students/[id]/forms/route.ts:32). A `FormSubmission` row
    // written before the ownership check existed can carry a `fileId`
    // belonging to another student, and this page renders that file's name
    // and a download link. Reading nothing is the right failure here: the
    // entry is already nullable and the UI handles a missing one.
    //
    // The scope value is `studentId` (= managedStudent.id), NOT the raw path
    // segment: `assertStaffCanManageStudent` accepts either the cuid or the
    // human login id (buildStudentIdentifierWhere), so filtering on the path
    // segment would silently return zero files whenever a teacher arrived by
    // the login id. `studentId` is the same value this route's own
    // `student.findUnique` is keyed by, so the two can never disagree.
    formFileIds.length > 0
      ? prisma.fileUpload.findMany({
          where: { id: { in: formFileIds }, studentId },
          select: {
            id: true,
            filename: true,
            mimeType: true,
            uploadedAt: true,
          },
        })
      : Promise.resolve([]),
    // Match & Connect Phase 2. Folded into the existing batch rather than
    // awaited on its own: this route already exhausts the Supavisor session
    // pool on /teacher/students/[id] (see the readiness comment below), and a
    // serial round trip for one PK lookup is exactly the shape that does it.
    getWorkProfile(studentId),
  ]);
  const formDefinitionById = new Map(FORMS.map((form) => [form.id, form]));
  const formFileById = new Map(formFiles.map((file) => [file.id, file]));

  // Parse progression (for xp/level/streaks/achievements display and goal-evidence building).
  // The persisted state uses the canonical engine shape (currentStreak/longestStreak as
  // flat numbers); the StudentDetail view contract nests them under streaks.daily.
  // Build the view shape from parseState rather than trusting JSON.parse output —
  // a stored row that lacks the nested shape would otherwise crash OverviewTab on render.
  const parsedProgression = parseState(student.progression?.state ?? null);
  const progression = {
    xp: parsedProgression.xp,
    level: parsedProgression.level,
    streaks: {
      daily: {
        current: parsedProgression.currentStreak,
        longest: parsedProgression.longestStreak,
      },
    },
    achievements: parsedProgression.achievements,
  };

  // Derive readiness from data already loaded in the findUnique above —
  // calling fetchStudentReadinessData here would re-fetch certifications,
  // portfolio, resume, public page, progression, and goals (8 extra queries
  // that exhaust the Supavisor session pool on /teacher/students/[id]).
  const readinessSnapshot = buildReadinessSnapshot({
    progressionState: student.progression?.state ?? null,
    orientationCompletedCount: student.orientationProgress.filter((p) => p.completed).length,
    orientationTotalCount: orientationItems.length,
    bhagCompleted: student.goals.some(
      (g) => g.level === "bhag" && g.status === "completed",
    ),
    certificationsEarned: student.certifications.filter(
      (c) => c.status === "completed",
    ).length,
    portfolioItemCount: student.portfolioItems.length,
    hasResume: Boolean(student.resumeData),
    portfolioShared: Boolean(student.publicCredentialPage?.isPublic),
  });
  const readinessResult = readinessSnapshot.readiness;

  // Build conversation summaries (message stats + preview, not full transcripts)
  // messages is take:1 desc — only the newest message is loaded for the preview.
  const conversationSummaries = student.conversations.map((c) => {
    const lastMsg = c.messages[0] ?? null;

    return {
      id: c.id,
      module: c.module,
      stage: c.stage,
      title: c.title,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      messageCount: c._count.messages,
      lastMessagePreview: lastMsg
        ? lastMsg.content.substring(0, 150) + (lastMsg.content.length > 150 ? "..." : "")
        : null,
    };
  });
  const goalPlans = serializeGoalPlanEntries(await buildGoalPlanEntries({
    goals: student.goals,
    links: student.goalResourceLinks
      .map((link) => toGoalResourceLinkView(link))
      .filter((link): link is NonNullable<typeof link> => !!link),
  }));
  const goalEvidence = serializeGoalEvidenceEntries(buildGoalEvidenceEntries({
    links: goalPlans.flatMap((plan) => plan.links),
    progressionState: parsedProgression,
    formSubmissions: student.formSubmissions,
    orientationProgress: student.orientationProgress,
    certifications: student.certifications.map((certification) => ({
      certType: certification.certType,
      status: certification.status,
      startedAt: certification.startedAt,
      completedAt: certification.completedAt,
      requirements: certification.requirements.map((requirement) => ({
        templateId: requirement.templateId,
        completed: requirement.completed,
        completedAt: requirement.completedAt,
        verifiedBy: requirement.verifiedBy,
        verifiedAt: requirement.verifiedAt,
      })),
    })),
    portfolioItems: student.portfolioItems,
    resumeData: student.resumeData,
    publicCredentialPage: student.publicCredentialPage,
    applications: student.applications,
    eventRegistrations: student.eventRegistrations,
  }));
  const reviewQueue = serializeGoalReviewQueue(buildGoalReviewQueue({
    goals: student.goals,
    links: goalPlans.flatMap((plan) => plan.links),
    evidenceEntries: goalEvidence,
  }));

  const activeEnrollment =
    student.classEnrollments.find((enrollment) => enrollment.status === "active") ??
    student.classEnrollments[0];
  const programType = normalizeProgramType(activeEnrollment?.class.programType);

  return NextResponse.json({
    student: {
      id: student.id,
      studentId: student.studentId,
      displayName: student.displayName,
      email: student.email,
      isActive: student.isActive,
      createdAt: student.createdAt,
      programType,
    },
    progression,
    readinessScore: readinessResult.score,
    readinessBreakdown: readinessResult.breakdown,
    goals: student.goals,
    goalPlans,
    goalEvidence,
    reviewQueue,
    formSubmissions: student.formSubmissions.map((submission) => {
      const form = formDefinitionById.get(submission.formId);
      const file = formFileById.get(submission.fileId);
      const sigFile = submission.signatureFileId ? formFileById.get(submission.signatureFileId) : null;
      return {
        id: submission.id,
        formId: submission.formId,
        title:
          form?.title ||
          (submission.formId === "orientation-intake"
            ? "Official SPOKES Intake & Student Profile"
            : submission.formId),
        description: form?.description || null,
        status: submission.status,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
        reviewedAt: submission.reviewedAt,
        notes: submission.notes,
        file: file
          ? {
              id: file.id,
              filename: file.filename,
              mimeType: file.mimeType,
              uploadedAt: file.uploadedAt,
            }
          : null,
        signatureFile: sigFile
          ? { id: sigFile.id, filename: sigFile.filename }
          : null,
      };
    }),
    orientation: {
      items: orientationItems,
      progress: student.orientationProgress,
      approval: student.orientationApproval
        ? {
            approvedAt: student.orientationApproval.approvedAt,
            source: student.orientationApproval.source,
            approverName: student.orientationApproval.approvedBy?.displayName ?? null,
            // False when the approval row exists but its milestone did not
            // save; the review then offers to finish it.
            milestoneSaved: parsedProgression.orientationComplete,
          }
        : null,
      ...approvalAccess,
    },
    certification: {
      templates: certTemplates,
      cert: student.certifications[0] || null,
    },
    publicCredentialPage: student.publicCredentialPage,
    applications: student.applications,
    eventRegistrations: student.eventRegistrations,
    portfolio: student.portfolioItems,
    hasResume: !!student.resumeData,
    files: student.files,
    appointments: student.appointments.map((appointment) => ({
      ...appointment,
      advisorName: appointment.advisor.displayName,
    })),
    tasks: student.assignedTasks.map((task) => ({
      ...task,
      createdByName: task.createdBy.displayName,
    })),
    notes: student.caseNotes.map((note) => ({
      ...note,
      authorName: note.author.displayName,
    })),
    alerts: student.alerts,
    conversations: conversationSummaries,
    careerDiscovery: student.careerDiscovery
      ? {
          status: student.careerDiscovery.status,
          topClusters: student.careerDiscovery.topClusters,
          sageSummary: student.careerDiscovery.sageSummary,
          interests: safeJsonParse(student.careerDiscovery.interests),
          strengths: safeJsonParse(student.careerDiscovery.strengths),
          subjects: safeJsonParse(student.careerDiscovery.subjects),
          problems: safeJsonParse(student.careerDiscovery.problems),
          values: safeJsonParse(student.careerDiscovery.values),
          circumstances: safeJsonParse(student.careerDiscovery.circumstances),
          riasecScores: safeJsonParse(student.careerDiscovery.riasecScores),
          hollandCode: student.careerDiscovery.hollandCode,
          // Read through the taxonomy normalizer so legacy 16-framework rows
          // reach the teacher UI under their modernized cluster names.
          nationalClusters: parseAndNormalizeStoredNationalClusters(
            student.careerDiscovery.nationalClusters,
          ),
          transferableSkills: safeJsonParse(student.careerDiscovery.transferableSkills),
          workValues: safeJsonParse(student.careerDiscovery.workValues),
          assessmentSummary: student.careerDiscovery.assessmentSummary,
          completedAt: student.careerDiscovery.completedAt,
        }
      : null,
    // Match & Connect Phase 2: the student's own answers about when and how
    // they can work. Read through the same helper the student surfaces use so
    // stored JSON is parsed, not trusted. recordStudentView above covers this
    // read — it is the same surface.
    workProfile,
  });
});

function safeJsonParse(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
