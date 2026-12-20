import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MAILBOX_PAGE_SIZES } from '@/hooks/useMailboxList'

interface MailboxPagerProps {
  total: number
  page: number
  pageCount: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}

export const MailboxPager = ({ total, page, pageCount, pageSize, onPageChange, onPageSizeChange }: MailboxPagerProps) => {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  return (
    <nav className="mbx-foot" aria-label="Pages of mailboxes">
      <span>{first.toLocaleString()}–{last.toLocaleString()} of {total.toLocaleString()} {total === 1 ? 'mailbox' : 'mailboxes'}</span>
      <div className="mbx-row">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="mbx-btn mbx-outline" aria-label={`Rows per page: ${pageSize}`}>
              {pageSize} per page<ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={6} className="mbx-menu mbx-menu-compact">
            {MAILBOX_PAGE_SIZES.map((size) => (
              <DropdownMenuItem key={size} data-current={size === pageSize} onSelect={() => onPageSizeChange(size)}>
                {size} per page{size === pageSize && <Check className="mbx-end" aria-hidden="true" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <span>Page {page} of {pageCount}</span>
        <button type="button" className="mbx-btn mbx-outline mbx-icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="mbx-btn mbx-outline mbx-icon" aria-label="Next page" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
