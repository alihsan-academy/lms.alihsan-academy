'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginationControlsProps {
  currentPage: number
  totalItems: number
  pageSize?: number
  onPageChange: (page: number) => void
}

export function PaginationControls({
  currentPage,
  totalItems,
  pageSize = 10,
  onPageChange,
}: PaginationControlsProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  if (totalItems <= pageSize) return null

  const startIdx = (currentPage - 1) * pageSize + 1
  const endIdx = Math.min(currentPage * pageSize, totalItems)

  // Show up to 5 page numbers around currentPage
  const pages: number[] = []
  let startPage = Math.max(1, currentPage - 2)
  const endPage = Math.min(totalPages, startPage + 4)
  startPage = Math.max(1, endPage - 4)
  for (let p = startPage; p <= endPage; p++) {
    pages.push(p)
  }

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white px-4 py-3 rounded-xl border border-border shadow-xs mt-4">
      <p className="text-xs font-bold text-muted-foreground">
        Showing <span className="text-foreground font-extrabold">{startIdx}–{endIdx}</span> of{' '}
        <span className="text-foreground font-extrabold">{totalItems}</span>
      </p>

      <div className="flex items-center gap-1.5 flex-wrap justify-center">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-border bg-white hover:bg-muted text-xs font-bold text-foreground flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Prev</span>
        </button>

        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
              p === currentPage
                ? 'bg-[#1A6B4A] text-white shadow-xs'
                : 'border border-border bg-white text-foreground hover:bg-muted'
            }`}
          >
            {p}
          </button>
        ))}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-border bg-white hover:bg-muted text-xs font-bold text-foreground flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span>Next</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
