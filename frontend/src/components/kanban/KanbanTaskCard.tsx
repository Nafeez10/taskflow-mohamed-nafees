import type { CSSProperties } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { formatDate, isOverdue } from '@/utils/date';
import { cn } from '@/lib/utils';
import type { Task, User } from '@/types';
import { Pencil, Trash2, Calendar, GripVertical } from 'lucide-react';
import { TASK_PRIORITY_STYLES } from '@/constants/tasks';
import { getInitials } from '@/utils/user';

const MAX_VISIBLE_AVATARS = 2;

interface Props {
  task: Task;
  assignees: User[];
  canEdit: boolean;
  canAssign: boolean;
  canDelete: boolean;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  isDragOverlay?: boolean;
}

const KanbanTaskCard = ({
  task,
  assignees,
  canEdit,
  canAssign,
  canDelete,
  onEdit,
  onDelete,
  isDragOverlay = false,
}: Props) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'Task', task },
    disabled: isDragOverlay || !canEdit,
  });

  const overdue = isOverdue(task.due_date) && task.status !== 'done';
  const visibleAssignees = assignees.slice(0, MAX_VISIBLE_AVATARS);
  const overflowCount = assignees.length - MAX_VISIBLE_AVATARS;
  const canOpenSheet = canEdit || canAssign;

  const style: CSSProperties | undefined = isDragOverlay
    ? undefined
    : {
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
      };

  return (
    <div
      ref={setNodeRef}
      {...(canEdit ? attributes : {})}
      {...(canEdit ? listeners : {})}
      style={style}
      className={cn(
        'bg-card border rounded-lg p-3 space-y-2 group',
        'hover:shadow-sm transition-shadow',
        canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
        isDragOverlay && 'shadow-lg rotate-1 cursor-grabbing',
        isDragging && 'cursor-grabbing',
      )}
    >
      <div className="flex items-start gap-1.5 min-h-[1.5rem]">
        {canEdit && (
          <GripVertical className="mt-0.5 shrink-0 h-3.5 w-3.5 text-muted-foreground/30 opacity-0 group-hover:opacity-100 transition-opacity" />
        )}

        <p
          onClick={() => canOpenSheet && onEdit(task)}
          className={cn(
            'flex-1 text-sm font-medium leading-snug',
            canOpenSheet && 'cursor-pointer hover:underline',
          )}
        >
          {task.title}
        </p>

        {(canOpenSheet || canDelete) && (
          <div className="flex shrink-0 gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            {canOpenSheet && (
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5"
                onClick={() => onEdit(task)}
                aria-label="Edit task"
              >
                <Pencil className="h-3 w-3" />
              </Button>
            )}
            {canDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5 text-destructive hover:text-destructive"
                onClick={() => onDelete(task)}
                aria-label="Delete task"
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            )}
          </div>
        )}
      </div>

      {task.description && (
        <p className="text-xs text-muted-foreground line-clamp-2 pl-5">{task.description}</p>
      )}

      <div className="flex items-center justify-between gap-2 pl-5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            className={cn(
              'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
              TASK_PRIORITY_STYLES[task.priority],
            )}
          >
            {task.priority}
          </div>

          {task.due_date && (
            <span
              className={cn(
                'flex items-center gap-0.5 text-xs',
                overdue ? 'text-destructive font-medium' : 'text-muted-foreground',
              )}
            >
              <Calendar className="h-3 w-3" />
              {overdue ? 'Overdue' : formatDate(task.due_date)}
            </span>
          )}
        </div>

        {assignees.length > 0 && (
          <AvatarGroup className="shrink-0">
            {visibleAssignees.map((user) => (
              <Avatar key={user.id} size="sm">
                <AvatarFallback className="text-xs">{getInitials(user.name)}</AvatarFallback>
              </Avatar>
            ))}
            {overflowCount > 0 && (
              <AvatarGroupCount className="text-xs">+{overflowCount}</AvatarGroupCount>
            )}
          </AvatarGroup>
        )}
      </div>
    </div>
  );
};

export default KanbanTaskCard;
