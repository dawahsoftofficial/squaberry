'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { bulkEnquiryAction } from '../actions';
import AdminIcon from './AdminIcon';

// The inbox list, with a checkbox on every row. Selecting any shows a bar to archive them or, after a
// confirm, delete them for good. Everything posts to bulkEnquiryAction, which works without JavaScript
// too (the checkboxes are a plain form).

export type EnquiryRow = {
  id: number;
  name: string;
  initials: string;
  contact: string;
  status: string;
  product: string | null;
  topic: string | null;
  excerpt: string;
  createdIso: string;
  createdText: string;
};

type Props = { rows: EnquiryRow[]; status: string; type: string };

export default function EnquiryList({ rows, status, type }: Props) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const allBox = useRef<HTMLInputElement>(null);
  const count = selected.size;
  const allSelected = count > 0 && count === rows.length;

  // Keep only ids still on the page (after a filter change or a delete).
  useEffect(() => {
    setSelected(current => new Set([...current].filter(id => rows.some(row => row.id === id))));
  }, [rows]);
  useEffect(() => { if (allBox.current) allBox.current.indeterminate = count > 0 && !allSelected; }, [count, allSelected]);
  useEffect(() => { if (!count) setConfirming(false); }, [count]);

  function toggle(id: number) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <form action={bulkEnquiryAction} className="enquiry-bulk-form">
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="type" value={type} />

      <div className={`enquiry-head-row${count ? ' is-selecting' : ''}`}>
        <label className="enquiry-check" title={allSelected ? 'Clear selection' : 'Select all'}>
          <input
            ref={allBox}
            type="checkbox"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map(row => row.id)))}
            aria-label={allSelected ? 'Clear selection' : `Select all ${rows.length} enquiries`}
          />
          {!count && <span className="enquiry-check-text" aria-hidden="true">Select all</span>}
        </label>
        {count > 0 ? (
          <div className="enquiry-bulkbar" role="region" aria-label="Selected enquiries">
            {confirming ? (
              <>
                <p><strong>Delete {count} {count === 1 ? 'enquiry' : 'enquiries'}?</strong> <span className="enquiry-bulk-note">This can’t be undone.</span></p>
                <input type="hidden" name="confirm" value="yes" />
                <div className="enquiry-bulk-actions">
                  <button type="button" className="enquiry-bulk-button" onClick={() => setConfirming(false)}>Cancel</button>
                  <button type="submit" name="action" value="delete" className="enquiry-bulk-button is-danger" autoFocus>
                    <AdminIcon name="trash" /> Delete {count}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  <strong>{count} selected</strong>
                  {!allSelected && <> · <button type="button" className="enquiry-link-button" onClick={() => setSelected(new Set(rows.map(row => row.id)))}>Select all {rows.length}</button></>}
                  {' · '}<button type="button" className="enquiry-link-button" onClick={() => setSelected(new Set())}>Clear</button>
                </p>
                <div className="enquiry-bulk-actions">
                  {status !== 'archived' && (
                    <button type="submit" name="action" value="archive" className="enquiry-bulk-button">Archive</button>
                  )}
                  <button type="button" className="enquiry-bulk-button is-danger" onClick={() => setConfirming(true)}>
                    <AdminIcon name="trash" /> Delete…
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="enquiry-columns" aria-hidden="true">
            <span>Sender</span><span>Enquiry</span><span>Status</span><span>Received</span>
          </div>
        )}
      </div>
      <ul className="enquiry-list">
        {rows.map(row => (
          <li key={row.id} className={`enquiry-row is-${row.status}${selected.has(row.id) ? ' is-selected' : ''}`}>
            <label className="enquiry-check">
              <input type="checkbox" name="ids" value={row.id} checked={selected.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Select the enquiry from ${row.name}`} />
            </label>
            <Link href={`/admin/enquiries/${row.id}`}>
              <span className="enquiry-sender">
                <span className="enquiry-avatar" aria-hidden="true">{row.initials}</span>
                <span className="enquiry-who">
                  <strong>{row.name}</strong>
                  <span>{row.contact}</span>
                </span>
              </span>
              <span className="enquiry-excerpt">
                {row.product
                  ? <strong><span className="product-badge">{row.product}</span> {row.topic}</strong>
                  : row.topic && <strong>{row.topic}</strong>}
                <span>{row.excerpt}</span>
              </span>
              <span className={`status-badge is-${row.status}`}>{row.status}</span>
              <time dateTime={row.createdIso}>{row.createdText}</time>
              <AdminIcon name="right" />
            </Link>
          </li>
        ))}
      </ul>
    </form>
  );
}
