import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useOrganizations } from '@/api/routes/OrganizationsAPI';
import { useMyInvitations } from '@/api/routes/InvitationsAPI';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { hasPermission } from '@/constants/rbac';
import { getInitials } from '@/utils/user';
import { cn } from '@/lib/utils';
import {
  Building2,
  CheckSquare,
  ChevronsUpDown,
  ClipboardList,
  FolderKanban,
  LogOut,
  Mail,
  Settings,
} from 'lucide-react';

interface AppSidebarProps {
  onNavigate?: () => void;
  onRequestLogout: () => void;
}

const navItemClass = (active: boolean) =>
  cn(
    'flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
    active
      ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
      : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
  );

const AppSidebar = ({ onNavigate, onRequestLogout }: AppSidebarProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { orgId } = useParams<{ orgId?: string }>();
  const { organizations } = useOrganizations();
  const { invitations } = useMyInvitations();

  const currentOrg = orgId ? organizations.find((o) => o.id === orgId) : undefined;
  const canOpenOrgSettings =
    !!currentOrg &&
    (hasPermission(currentOrg.my_permissions, 'ORG_UPDATE') ||
      hasPermission(currentOrg.my_permissions, 'ORG_MANAGE_MEMBERS') ||
      hasPermission(currentOrg.my_permissions, 'ORG_DELETE'));

  const handleSelectOrg = (path: string) => {
    onNavigate?.();
    navigate(path);
  };

  const handleLogoutClick = () => {
    onNavigate?.();
    onRequestLogout();
  };

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4">
        <Link
          to="/organizations"
          onClick={onNavigate}
          className="flex items-center gap-2 font-semibold text-sm text-sidebar-foreground"
        >
          <CheckSquare className="h-5 w-5 text-sidebar-foreground" />
          <span>TaskSetter</span>
        </Link>
      </div>

      {/* Switcher + Navigation */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-6">
        <div className="space-y-1.5">
          <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-full items-center justify-between gap-2 rounded-md border border-sidebar-border bg-background/60 px-2.5 py-2 text-xs font-medium transition-colors hover:bg-sidebar-accent outline-none cursor-pointer">
              <span className="flex items-center gap-2 min-w-0">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{currentOrg?.name ?? 'All Workspaces'}</span>
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" className="w-56">
              {organizations.map((org) => (
                <DropdownMenuItem
                  key={org.id}
                  onClick={() => handleSelectOrg(`/orgs/${org.id}/projects`)}
                  className={cn(
                    'cursor-pointer justify-between',
                    org.id === orgId && 'bg-accent font-medium',
                  )}
                >
                  <span className="truncate">{org.name}</span>
                  <span className="text-[10px] text-muted-foreground uppercase ml-2">
                    {org.role_label}
                  </span>
                </DropdownMenuItem>
              ))}
              {organizations.length > 0 && <DropdownMenuSeparator />}
              <DropdownMenuItem
                onClick={() => handleSelectOrg('/organizations')}
                className="cursor-pointer"
              >
                All Organizations
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <nav aria-label="Main navigation" className="space-y-1">
          <Link
            to="/organizations"
            onClick={onNavigate}
            className={navItemClass(pathname === '/organizations')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Building2 className="h-4 w-4 shrink-0" />
              <span className="truncate">Organizations</span>
            </span>
          </Link>

          <Link
            to="/my-tasks"
            onClick={onNavigate}
            className={navItemClass(pathname === '/my-tasks')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ClipboardList className="h-4 w-4 shrink-0" />
              <span className="truncate">My Tasks</span>
            </span>
          </Link>

          <Link
            to="/invitations"
            onClick={onNavigate}
            className={navItemClass(pathname === '/invitations')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Mail className="h-4 w-4 shrink-0" />
              <span className="truncate">Invitations</span>
            </span>
            {invitations.length > 0 && (
              <Badge variant="secondary" className="h-5 px-1.5 text-[11px] font-semibold">
                {invitations.length}
              </Badge>
            )}
          </Link>
        </nav>

        {currentOrg && (
          <div className="space-y-1.5">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
              {currentOrg.name}
            </p>
            <nav aria-label="Organization navigation" className="space-y-1">
              <Link
                to={`/orgs/${currentOrg.id}/projects`}
                onClick={onNavigate}
                className={navItemClass(pathname.startsWith(`/orgs/${currentOrg.id}/projects`))}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FolderKanban className="h-4 w-4 shrink-0" />
                  <span className="truncate">Projects</span>
                </span>
              </Link>

              {canOpenOrgSettings && (
                <Link
                  to={`/orgs/${currentOrg.id}/settings`}
                  onClick={onNavigate}
                  className={navItemClass(pathname === `/orgs/${currentOrg.id}/settings`)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Settings className="h-4 w-4 shrink-0" />
                    <span className="truncate">Org Settings</span>
                  </span>
                </Link>
              )}
            </nav>
          </div>
        )}
      </div>

      {/* User footer */}
      <div className="mt-auto border-t border-sidebar-border p-3 space-y-2">
        <div className="flex items-center gap-2.5 px-1.5 py-1">
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback className="text-xs">{getInitials(user?.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate leading-tight">{user?.name}</p>
            <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogoutClick}
          className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );
};

export default AppSidebar;

