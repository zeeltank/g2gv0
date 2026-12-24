'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Editor, Frame } from '@craftjs/core';
import { FileText } from 'lucide-react';

import { TextBlock } from '@/components/document-template/blocks/TextBlock';
import { ImageBlock } from '@/components/document-template/blocks/ImageBlock';
import { ContainerBlock } from '@/components/document-template/blocks/ContainerBlock';
import { A4PageBlock } from '@/components/document-template/blocks/A4PageBlock';
import { DocumentContainer } from '@/components/document-template/blocks/DocumentContainer';
import { ButtonBlock } from '@/components/document-template/blocks/ButtonBlock';
import { DividerBlock } from '@/components/document-template/blocks/DividerBlock';
import { GridBlock } from '@/components/document-template/blocks/GridBlock';
import { ShapeBlock } from '@/components/document-template/blocks/ShapeBlock';
import { TableBlock } from '@/components/document-template/blocks/TableBlock';
import { DrawingBlock } from '@/components/document-template/blocks/DrawingBlock';
import { LineBlock } from '@/components/document-template/blocks/LineBlock';
import { normalizeTemplateDocument } from '@/components/document-template/editor/utils/documentModel';
import { fetchTemplate } from '@/app/document-templates/api';

const RESOLVER = {
  TextBlock,
  ImageBlock,
  ContainerBlock,
  A4PageBlock,
  DocumentContainer,
  ButtonBlock,
  DividerBlock,
  GridBlock,
  ShapeBlock,
  TableBlock,
  DrawingBlock,
  LineBlock,
};

// One A4 page as the designer lays it out (A4PageBlock), plus the 48px control
// strip above the sheet that the thumbnail crops away.
const PAGE_W = 794;
const PAGE_H = 1123;
const CONTROL_STRIP = 48;

// Template content is fetched once per template and shared by every card and
// the preview modal, so reopening a template never costs a second request.
const contentCache = new Map<number, Promise<string>>();

function loadContent(id: number): Promise<string> {
  let pending = contentCache.get(id);
  if (!pending) {
    pending = fetchTemplate(id).then((t) => t.content);
    pending.catch(() => contentCache.delete(id));
    contentCache.set(id, pending);
  }
  return pending;
}

/**
 * A read-only, scaled render of a saved template's first page — the equivalent
 * of Canva's card preview. It loads lazily, only once the card scrolls into view.
 */
export function TemplateThumbnail({
  templateId,
  content: inlineContent,
  className = '',
}: {
  templateId: number;
  /** Serialized document supplied directly (built-in samples) — nothing is fetched. */
  content?: string;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [fetched, setFetched] = useState<string | null>(null);
  const inlineNormalized = useMemo(
    () => (inlineContent ? normalizeTemplateDocument(inlineContent) : null),
    [inlineContent]
  );
  const content = inlineNormalized ?? fetched;
  const [failed, setFailed] = useState(false);
  const [scale, setScale] = useState(0.3);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / PAGE_W));
    ro.observe(el);
    setScale(el.clientWidth / PAGE_W);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || inlineContent) return;
    let cancelled = false;
    loadContent(templateId)
      .then((c) => {
        if (!cancelled) setFetched(normalizeTemplateDocument(c));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, templateId, inlineContent]);

  return (
    <div
      ref={hostRef}
      className={`relative w-full overflow-hidden bg-white ${className}`}
      style={{ aspectRatio: `${PAGE_W} / ${PAGE_H}` }}
    >
      {content && !failed ? (
        <div
          className="pointer-events-none absolute top-0 left-0 origin-top-left select-none"
          style={{
            width: PAGE_W,
            transform: `scale(${scale}) translateY(-${CONTROL_STRIP}px)`,
          }}
          aria-hidden
        >
          <Editor resolver={RESOLVER} enabled={false}>
            <Frame data={content} />
          </Editor>
        </div>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-50 text-slate-300">
          <FileText className="size-8" />
        </div>
      )}
    </div>
  );
}
