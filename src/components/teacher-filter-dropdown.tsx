'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import { ChevronDown, Search, Check, X } from 'lucide-react'

interface TeacherOption {
  id: string
  name: string
  email?: string
}

interface TeacherFilterDropdownProps {
  value: string
  onChange: (value: string) => void
  teachers: TeacherOption[]
  unassignedCount: number
}

export function TeacherFilterDropdown({
  value,
  onChange,
  teachers,
  unassignedCount,
}: TeacherFilterDropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20)
    } else {
      setSearch('')
    }
  }, [isOpen])

  const selectedLabel = useMemo(() => {
    if (value === 'all') return 'All Teachers'
    if (value === 'unassigned') return `⚠️ Unassigned (${unassignedCount})`
    if (value === 'assigned') return 'Assigned (Has Teacher)'
    const found = teachers.find((t) => t.id === value)
    return found?.name || 'All Teachers'
  }, [value, teachers, unassignedCount])

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return teachers
    return teachers.filter(
      (t) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.email || '').toLowerCase().includes(q)
    )
  }, [teachers, search])

  const handleSelect = (val: string) => {
    onChange(val)
    setIsOpen(false)
  }

  return (
    <div ref={containerRef} className="relative min-w-[180px] sm:min-w-[210px]">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full p-2.5 pr-8 border-2 rounded-xl bg-white font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none h-11 cursor-pointer text-xs flex items-center justify-between text-left transition-colors ${
          value === 'unassigned'
            ? 'border-amber-400 bg-amber-50/60 text-amber-950 ring-2 ring-amber-300/40'
            : 'border-border hover:border-primary/40'
        }`}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown
          className={`absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-full sm:w-72 bg-white border-2 border-border rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="p-2 border-b border-border bg-muted/30">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teacher name..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-border bg-white text-base sm:text-xs font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 min-h-[36px]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-1 space-y-0.5">
            {!search.trim() && (
              <>
                <button
                  type="button"
                  onClick={() => handleSelect('all')}
                  className={`w-full px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-between text-left cursor-pointer transition-colors min-h-[38px] ${
                    value === 'all' ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted/60'
                  }`}
                >
                  <span>All Teachers</span>
                  {value === 'all' && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelect('unassigned')}
                  className={`w-full px-2.5 py-2 rounded-lg text-xs font-extrabold flex items-center justify-between text-left cursor-pointer transition-colors min-h-[38px] ${
                    value === 'unassigned'
                      ? 'bg-amber-100 text-amber-950'
                      : 'text-amber-800 bg-amber-50/60 hover:bg-amber-100/70'
                  }`}
                >
                  <span>⚠️ Unassigned ({unassignedCount})</span>
                  {value === 'unassigned' && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelect('assigned')}
                  className={`w-full px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-between text-left cursor-pointer transition-colors min-h-[38px] ${
                    value === 'assigned' ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted/60'
                  }`}
                >
                  <span>Assigned (Has Teacher)</span>
                  {value === 'assigned' && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
                <div className="my-1 border-t border-border/70" />
              </>
            )}

            {filteredTeachers.length > 0 ? (
              filteredTeachers.map((t) => {
                const isSelected = value === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelect(t.id)}
                    className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 text-left cursor-pointer transition-colors min-h-[40px] ${
                      isSelected ? 'bg-primary/10 text-primary font-bold' : 'text-foreground font-semibold hover:bg-muted/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate leading-tight">{t.name}</p>
                      {t.email && (
                        <p className="text-[10px] font-medium text-muted-foreground truncate">{t.email}</p>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                  </button>
                )
              })
            ) : (
              <div className="px-3 py-4 text-center text-xs font-semibold text-muted-foreground">
                No teachers found matching &quot;{search}&quot;
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
