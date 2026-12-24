/**
 * Built-in sample designs — what the gallery offers before anyone has saved a
 * template, the way Canva shows ready-made designs for a category.
 *
 * They are code, not rows, so they exist in every product and every organisation
 * without seeding a database. Picking one ("Customize this template") saves a
 * private copy for the organisation, which is the thing that is then edited.
 *
 * Each sample is one A4 portrait page (794 × 1123) of absolutely positioned
 * overlay blocks — the same block props the designer itself writes.
 */

import type { TemplateCategory } from '@/app/document-templates/api';

export interface SampleTemplate {
  key: string;
  name: string;
  category: TemplateCategory;
  description: string;
  /** Serialized Craft.js document. */
  content: string;
}

type Node = Record<string, unknown>;

const PAGE = 'page_1';

class Builder {
  private nodes: Record<string, Node> = {};
  private order: string[] = [];
  private n = 0;

  private add(resolvedName: string, displayName: string, props: Record<string, unknown>) {
    const id = `n${++this.n}`;
    this.nodes[id] = {
      type: { resolvedName },
      isCanvas: false,
      props: { isOverlay: true, ...props },
      displayName,
      custom: {},
      hidden: false,
      nodes: [],
      linkedNodes: {},
      parent: PAGE,
    };
    this.order.push(id);
  }

  rect(x: number, y: number, w: number, h: number, fill: string, stroke = 'transparent', sw = 0, shape = 'square') {
    this.add('ShapeBlock', 'Shape', {
      shapeType: shape, fill, stroke, strokeWidth: sw, x, y, zIndex: 5,
      width: `${w}px`, height: `${h}px`, instanceNumber: 0,
    });
  }

  text(
    x: number, y: number, w: number, value: string, size: number, color: string,
    opts: { bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right' } = {},
  ) {
    this.add('TextBlock', 'Text', {
      html: `<p>${value}</p>`, x, y, zIndex: 20, width: `${w}px`, height: 'auto',
      backgroundColor: 'transparent', color, bold: !!opts.bold, italic: !!opts.italic,
      alignment: opts.align ?? 'left', fontSize: size, textEffect: 'none',
      effectColor: 'rgba(0,0,0,0.5)', textShape: 'none',
    });
  }

  image(x: number, y: number, w: number, h: number, src: string, radius = '0px') {
    this.add('ImageBlock', 'Frame', {
      src, objectFit: 'cover', borderRadius: radius, frameShape: 'none', x, y, zIndex: 15,
      width: `${w}px`, height: `${h}px`,
    });
  }

  line(x: number, y: number, w: number, color: string, sw = 2) {
    this.add('LineBlock', 'Line', {
      lineType: 'straight', stroke: color, strokeWidth: sw, strokeDasharray: 'none',
      startArrow: false, endArrow: false, x, y, zIndex: 10, width: w, height: 60,
    });
  }

  build(): string {
    return JSON.stringify({
      ROOT: {
        type: { resolvedName: 'DocumentContainer' }, isCanvas: true, props: {},
        displayName: 'Document', custom: {}, hidden: false, nodes: [PAGE], linkedNodes: {},
      },
      [PAGE]: {
        type: { resolvedName: 'A4PageBlock' }, isCanvas: true, props: {},
        displayName: 'A4 Page', custom: {}, hidden: false, nodes: this.order,
        linkedNodes: {}, parent: 'ROOT',
      },
      ...this.nodes,
    });
  }
}

const W = 794;
const H = 1123;

// --------------------------------------------------------------------------- certificates

function certificateGold(): string {
  const b = new Builder();
  b.rect(0, 0, W, H, '#fffdf6');
  b.rect(30, 30, W - 60, H - 60, 'transparent', '#c9a227', 6);
  b.rect(46, 46, W - 92, H - 92, 'transparent', '#c9a227', 1.5);
  b.rect(W / 2 - 45, 120, 90, 90, '#c9a227', 'transparent', 0, 'circle');
  b.text(W / 2 - 45, 150, 90, '★', 32, '#fffdf6', { bold: true, align: 'center' });
  b.text(80, 222, W - 160, '{{organisation_name}}', 15, '#8a6d12', { bold: true, align: 'center' });
  b.text(80, 250, W - 160, 'CERTIFICATE', 54, '#3b2f0b', { bold: true, align: 'center' });
  b.text(80, 322, W - 160, 'OF ACHIEVEMENT', 20, '#8a6d12', { align: 'center' });
  b.text(80, 420, W - 160, 'This certificate is proudly presented to', 16, '#4b4b4b', { align: 'center' });
  b.text(80, 470, W - 160, '{{recipient_name}}', 44, '#8a6d12', { bold: true, italic: true, align: 'center' });
  b.line(220, 540, W - 440, '#c9a227', 2);
  b.text(120, 600, W - 240, 'in recognition of outstanding performance and dedication, demonstrated with excellence throughout the year.', 17, '#3a3a3a', { align: 'center' });
  b.text(120, 760, 220, 'Date: ____________', 15, '#3a3a3a');
  b.line(W - 330, 905, 230, '#3b2f0b', 1.5);
  b.text(W - 330, 925, 230, 'Authorised signatory', 15, '#3a3a3a', { align: 'center' });
  return b.build();
}

function certificateModern(): string {
  const b = new Builder();
  b.rect(0, 0, W, H, '#ffffff');
  b.rect(0, 0, W, 230, '#1d4ed8');
  b.rect(0, 230, W, 14, '#60a5fa');
  b.text(60, 80, W - 120, 'CERTIFICATE', 50, '#ffffff', { bold: true, align: 'center' });
  b.text(60, 150, W - 120, 'OF COMPLETION', 20, '#dbeafe', { align: 'center' });
  b.text(60, 360, W - 120, 'THIS IS TO CERTIFY THAT', 15, '#64748b', { bold: true, align: 'center' });
  b.text(60, 410, W - 120, '{{recipient_name}}', 42, '#1e3a8a', { bold: true, align: 'center' });
  b.line(200, 480, W - 400, '#1d4ed8', 3);
  b.text(100, 540, W - 200, 'has successfully completed the programme and met every requirement set for it.', 18, '#334155', { align: 'center' });
  b.rect(W / 2 - 55, 700, 110, 110, '#1d4ed8', 'transparent', 0, 'circle');
  b.text(W / 2 - 55, 735, 110, 'SEAL', 20, '#ffffff', { bold: true, align: 'center' });
  b.line(90, 960, 220, '#1e3a8a', 1.5);
  b.text(90, 980, 220, 'Date', 15, '#475569', { align: 'center' });
  b.line(W - 310, 960, 220, '#1e3a8a', 1.5);
  b.text(W - 310, 980, 220, 'Signature', 15, '#475569', { align: 'center' });
  return b.build();
}

function certificateDark(): string {
  const b = new Builder();
  b.rect(0, 0, W, H, '#0f172a');
  b.rect(36, 36, W - 72, H - 72, 'transparent', '#f59e0b', 2);
  b.text(80, 200, W - 160, 'CERTIFICATE', 52, '#fbbf24', { bold: true, align: 'center' });
  b.text(80, 272, W - 160, 'OF APPRECIATION', 19, '#e2e8f0', { align: 'center' });
  b.line(300, 330, W - 600, '#f59e0b', 2);
  b.text(80, 420, W - 160, 'Presented with gratitude to', 17, '#cbd5e1', { align: 'center' });
  b.text(80, 470, W - 160, '{{recipient_name}}', 44, '#ffffff', { bold: true, italic: true, align: 'center' });
  b.text(120, 580, W - 240, 'for your exceptional commitment, professionalism and valuable contribution to the success of our team.', 18, '#cbd5e1', { align: 'center' });
  b.line(110, 900, 230, '#f59e0b', 1.5);
  b.text(110, 920, 230, 'Name &amp; designation', 14, '#94a3b8', { align: 'center' });
  b.line(W - 340, 900, 230, '#f59e0b', 1.5);
  b.text(W - 340, 920, 230, 'Date', 14, '#94a3b8', { align: 'center' });
  return b.build();
}

// --------------------------------------------------------------------------- ID cards

function idCard(accent: string, light: string, variant: 'band' | 'side' | 'minimal'): string {
  const b = new Builder();
  const x0 = (W - 340) / 2;
  const y0 = 120;
  b.rect(0, 0, W, H, '#f1f5f9');
  b.rect(x0, y0, 340, 540, '#ffffff', '#cbd5e1', 1.5);
  if (variant === 'band') {
    b.rect(x0, y0, 340, 130, accent);
    b.text(x0 + 20, y0 + 40, 300, '{{organisation_name}}', 20, '#ffffff', { bold: true, align: 'center' });
    b.text(x0 + 20, y0 + 76, 300, 'Identity Card', 13, light, { align: 'center' });
  } else if (variant === 'side') {
    b.rect(x0, y0, 70, 540, accent);
    b.text(x0 + 84, y0 + 24, 240, '{{organisation_name}}', 18, accent, { bold: true });
  } else {
    b.rect(x0, y0, 340, 12, accent);
    b.text(x0 + 20, y0 + 30, 300, '{{organisation_name}}', 18, accent, { bold: true, align: 'center' });
  }
  const left = variant === 'side' ? x0 + 94 : x0 + 20;
  const inner = variant === 'side' ? 226 : 300;
  b.rect(x0 + 120, y0 + 160, 100, 120, light, accent, 1.5, 'rounded-square');
  b.image(x0 + 122, y0 + 162, 96, 116, '{{photo}}', '10px');
  b.text(left, y0 + 300, inner, '{{full_name}}', 24, '#0f172a', { bold: true, align: 'center' });
  b.text(left, y0 + 340, inner, '{{designation}}', 15, accent, { align: 'center' });
  b.text(left, y0 + 395, inner, 'ID No: {{id_number}}', 14, '#334155', { align: 'center' });
  b.text(left, y0 + 425, inner, 'Phone: {{phone}}', 14, '#334155', { align: 'center' });
  b.text(left, y0 + 455, inner, 'Email: {{email}}', 13, '#334155', { align: 'center' });
  b.line(x0 + 110, y0 + 505, 120, '#94a3b8', 1);
  return b.build();
}

// --------------------------------------------------------------------------- circulars

function circular(accent: string, variant: 'letterhead' | 'banner' | 'notice'): string {
  const b = new Builder();
  b.rect(0, 0, W, H, '#ffffff');
  if (variant === 'banner') {
    b.rect(0, 0, W, 160, accent);
    b.text(60, 52, W - 120, '{{organisation_name}}', 28, '#ffffff', { bold: true });
    b.text(60, 100, W - 120, '{{organisation_address}} · {{organisation_phone}} · {{organisation_email}}', 12, '#e2e8f0');
  } else if (variant === 'letterhead') {
    b.text(60, 50, W - 120, '{{organisation_name}}', 26, accent, { bold: true, align: 'center' });
    b.text(60, 92, W - 120, '{{organisation_address}} · {{organisation_phone}} · {{organisation_email}}', 12, '#64748b', { align: 'center' });
    b.line(60, 125, W - 120, accent, 3);
  } else {
    b.rect(60, 50, 14, 90, accent);
    b.text(90, 56, W - 150, '{{organisation_name}}', 24, '#0f172a', { bold: true });
    b.text(90, 98, W - 150, '{{organisation_address}}', 13, accent);
  }
  b.text(60, 220, 250, 'Ref. No: {{reference_no}}', 14, '#334155');
  b.text(W - 310, 220, 250, 'Date: {{date}}', 14, '#334155', { align: 'right' });
  b.text(60, 290, W - 120, 'CIRCULAR', 30, '#0f172a', { bold: true, align: 'center' });
  b.text(60, 345, W - 120, 'Subject: ______________________________', 16, '#0f172a', { bold: true, align: 'center' });
  b.text(60, 420, W - 120, 'Dear All,', 16, '#1e293b');
  b.text(60, 460, W - 120, 'This is to inform everyone that ______________________________________________. Kindly take note of the above and ensure compliance within the stipulated time.', 16, '#1e293b');
  b.text(60, 640, W - 120, 'For any clarification, please contact the administration office.', 16, '#1e293b');
  b.line(W - 280, 900, 220, '#0f172a', 1.5);
  b.text(W - 280, 920, 220, 'Authorised signatory', 14, '#475569', { align: 'center' });
  return b.build();
}

// --------------------------------------------------------------------------- general letters

function letter(accent: string, variant: 'offer' | 'experience' | 'plain'): string {
  const b = new Builder();
  b.rect(0, 0, W, H, '#ffffff');
  b.rect(0, 0, 18, H, accent);
  b.text(70, 50, W - 140, '{{organisation_name}}', 24, accent, { bold: true });
  b.text(70, 88, W - 140, '{{organisation_address}} · {{organisation_phone}} · {{organisation_email}}', 12, '#64748b');
  b.line(70, 120, W - 140, '#e2e8f0', 2);
  b.text(70, 190, 300, 'Date: {{date}}', 14, '#334155');
  const title =
    variant === 'offer' ? 'OFFER OF EMPLOYMENT' : variant === 'experience' ? 'EXPERIENCE CERTIFICATE' : 'LETTER';
  b.text(70, 260, W - 140, title, 26, '#0f172a', { bold: true, align: 'center' });
  const body =
    variant === 'offer'
      ? 'Dear {{full_name}}, we are pleased to offer you the position of ____________ with effect from ____________. Your annual compensation will be ____________. Please sign and return a copy of this letter as acceptance.'
      : variant === 'experience'
        ? 'This is to certify that {{full_name}} worked with us as ____________ from ____________ to ____________. During this period their conduct and performance were found to be satisfactory. We wish them every success.'
        : 'Dear {{full_name}}, ______________________________________________________________________________.';
  b.text(70, 340, W - 140, body, 17, '#1e293b');
  b.text(70, 700, 300, 'Yours sincerely,', 16, '#1e293b');
  b.line(70, 830, 220, '#0f172a', 1.5);
  b.text(70, 850, 220, 'Authorised signatory', 14, '#475569');
  return b.build();
}

// --------------------------------------------------------------------------- catalogue

export const SAMPLE_TEMPLATES: SampleTemplate[] = [
  { key: 'cert-gold', name: 'Gold Border Certificate of Achievement', category: 'certificate', description: 'Classic gold frame with a seal.', content: certificateGold() },
  { key: 'cert-modern', name: 'Blue Modern Certificate of Completion', category: 'certificate', description: 'Bold header band, clean layout.', content: certificateModern() },
  { key: 'cert-dark', name: 'Dark & Gold Certificate of Appreciation', category: 'certificate', description: 'Dark background with gold accents.', content: certificateDark() },

  { key: 'id-band', name: 'Blue Header ID Card', category: 'id_card', description: 'Header band with photo and details.', content: idCard('#1d4ed8', '#dbeafe', 'band') },
  { key: 'id-side', name: 'Side Stripe ID Card', category: 'id_card', description: 'Vertical accent stripe.', content: idCard('#0f766e', '#ccfbf1', 'side') },
  { key: 'id-minimal', name: 'Minimal Violet ID Card', category: 'id_card', description: 'Thin top bar, centred details.', content: idCard('#7c3aed', '#ede9fe', 'minimal') },

  { key: 'circ-letterhead', name: 'Classic Letterhead Circular', category: 'circular', description: 'Centred letterhead and rule.', content: circular('#1e3a8a', 'letterhead') },
  { key: 'circ-banner', name: 'Banner Circular', category: 'circular', description: 'Coloured banner header.', content: circular('#0f766e', 'banner') },
  { key: 'circ-notice', name: 'Notice Circular', category: 'circular', description: 'Accent bar with official notice.', content: circular('#b91c1c', 'notice') },

  { key: 'letter-offer', name: 'Offer Letter', category: 'general', description: 'Offer of employment with signature block.', content: letter('#1d4ed8', 'offer') },
  { key: 'letter-exp', name: 'Experience Certificate', category: 'general', description: 'Service / experience letter.', content: letter('#0f766e', 'experience') },
  { key: 'letter-plain', name: 'Plain Letter', category: 'general', description: 'Blank letterhead to write on.', content: letter('#7c3aed', 'plain') },
];
