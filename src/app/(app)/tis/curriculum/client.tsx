"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, BookOpen, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, Empty, IconButton, useAction } from "@/components/ui";
import { LessonDialog, TrackDialog, useTis } from "@/components/tis";
import { deleteLesson, deleteTrack, moveLesson } from "@/lib/actions/tis";
import { hours } from "@/lib/utils";

export function CurriculumClient() {
  const t = useTis();
  const { run } = useAction();
  const [track, setTrack] = React.useState<string | "new" | null>(null);
  const [lesson, setLesson] = React.useState<{ trackId: string; id?: string } | null>(null);
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 py-5 md:px-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-muted">Each lesson links to its prepared content (slides, folder or doc) so any instructor can pick it up.</p>
        {t.isManager && (
          <Button size="sm" variant="primary" onClick={() => setTrack("new")}>
            <Plus />
            New curriculum
          </Button>
        )}
      </div>
      {!t.tracks.length && <Empty icon={<BookOpen />} title="No curriculum yet" />}
      {t.tracks.map((tr) => {
        const lessons = t.lessons.filter((l) => l.trackId === tr.id);
        const classes = t.classes.filter((c) => c.trackId === tr.id && c.active).length;
        return (
          <Card
            key={tr.id}
            title={
              <span className="flex items-center gap-2">
                {tr.name}
                {tr.level && <Badge>{tr.level}</Badge>}
                {tr.ageRange && <span className="text-xs font-normal text-muted">Ages {tr.ageRange}</span>}
                {!tr.active && <Badge tone="amber">Not in use</Badge>}
              </span>
            }
            action={
              t.isManager && (
                <span className="flex gap-1">
                  <IconButton label="Edit curriculum" onClick={() => setTrack(tr.id)}>
                    <Pencil />
                  </IconButton>
                  <IconButton label="Delete curriculum" onClick={() => confirm(`Delete ${tr.name} and its lessons?`) && run(() => deleteTrack(tr.id))}>
                    <Trash2 />
                  </IconButton>
                </span>
              )
            }
          >
            {(tr.description || classes > 0) && (
              <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">
                {tr.description} {classes > 0 && <span className="text-subtle">· Used by {classes} active class{classes === 1 ? "" : "es"}</span>}
              </p>
            )}
            <ol>
              {lessons.map((l, i) => (
                <li key={l.id} className="group flex items-start gap-3 border-b border-line/70 px-4 py-2.5 last:border-0">
                  <span className="tabular mt-0.5 w-5 shrink-0 text-right text-xs text-subtle">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[13px] font-medium">
                      {l.title}
                      <span className="text-xs font-normal text-subtle">{hours(l.durationMin)}</span>
                    </div>
                    {l.objectives && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{l.objectives}</p>}
                    {l.materials && <p className="mt-0.5 text-xs text-subtle">Materials: {l.materials}</p>}
                  </div>
                  {l.contentUrl ? (
                    <a href={l.contentUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-info hover:underline">
                      <ExternalLink className="size-3" />
                      Content
                    </a>
                  ) : (
                    <span className="text-xs text-warn">No content link</span>
                  )}
                  {t.isManager && (
                    <span className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <IconButton label="Move up" className="size-6" disabled={i === 0} onClick={() => run(() => moveLesson(l.id, -1))}>
                        <ArrowUp />
                      </IconButton>
                      <IconButton label="Move down" className="size-6" disabled={i === lessons.length - 1} onClick={() => run(() => moveLesson(l.id, 1))}>
                        <ArrowDown />
                      </IconButton>
                      <IconButton label="Edit lesson" className="size-6" onClick={() => setLesson({ trackId: tr.id, id: l.id })}>
                        <Pencil />
                      </IconButton>
                      <IconButton label="Delete lesson" className="size-6" onClick={() => confirm(`Delete “${l.title}”?`) && run(() => deleteLesson(l.id))}>
                        <Trash2 />
                      </IconButton>
                    </span>
                  )}
                </li>
              ))}
              {!lessons.length && <li className="px-4 py-4 text-[13px] text-subtle">No lessons yet.</li>}
            </ol>
            {t.isManager && (
              <div className="border-t border-line px-3 py-2">
                <Button size="sm" variant="ghost" onClick={() => setLesson({ trackId: tr.id })}>
                  <Plus />
                  Add lesson
                </Button>
              </div>
            )}
          </Card>
        );
      })}
      {track && <TrackDialog track={track === "new" ? undefined : t.track(track)} onClose={() => setTrack(null)} />}
      {lesson && <LessonDialog trackId={lesson.trackId} lesson={t.lesson(lesson.id)} onClose={() => setLesson(null)} />}
    </div>
  );
}
