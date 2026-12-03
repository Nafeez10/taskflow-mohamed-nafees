import { Link, useNavigate, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useOrganizations } from '@/api/routes/OrganizationsAPI';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import {
  LogOut,
  CheckSquare,
  ClipboardList,
  Building2,
  ChevronsUpDown,
  Settings,
} from 'lucide-react';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { orgId } = useParams<{ orgId?: string }>();
  const { organizations } = useOrganizations();

  const currentOrg = orgId ? organizations.find((o) => o.id === orgId) : undefined;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) ?? '??';

  return (
    <header className="border-b bg-background sticky top-0 z-50">
      <div className="container mx-auto flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-4">
          <Link to="/organizations" className="flex items-center gap-2 font-semibold text-sm">
            <CheckSquare className="h-5 w-5" />
            TaskFlow
          </Link>

          {/* Organization Switcher */}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1.5 h-8 px-2.5 rounded-md border bg-muted/40 hover:bg-accent text-xs font-medium transition-colors outline-none cursor-pointer">
              <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="max-w-36 truncate">
                {currentOrg?.name ?? 'Organizations'}
              </span>
              <ChevronsUpDown className="h-3 w-3 text-muted-foreground" />
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" className="w-56">
              {organizations.map((org) => (
                <DropdownMenuItem
                  key={org.id}
                  onClick={() => navigate(`/orgs/${org.id}/projects`)}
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
                onClick={() => navigate('/organizations')}
                className="cursor-pointer"
              >
                All Organizations
              </DropdownMenuItem>
              {currentOrg && (
                <DropdownMenuItem
                  onClick={() => navigate(`/orgs/${currentOrg.id}/settings`)}
                  className="cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5 mr-2" />
                  Organization Settings
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <nav className="hidden sm:flex items-center gap-1">
            {currentOrg ? (
              <Link
                to={`/orgs/${currentOrg.id}/projects`}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors',
                  pathname.includes('/projects')
                    ? 'bg-accent text-accent-foreground font-medium'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                )}
              >
                Projects
              </Link>
            ) : (
              <Link
                to="/organizations"
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors',
                  pathname === '/organizations'
                    ? 'bg-accent text-accent-foreground font-medium'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                )}
              >
                Workspaces
              </Link>
            )}

            <Link
              to="/my-tasks"
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors',
                pathname === '/my-tasks'
                  ? 'bg-accent text-accent-foreground font-medium'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
              )}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              My Tasks
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 h-8 px-2 rounded-md hover:bg-accent transition-colors outline-none cursor-pointer">
              <Avatar className="h-7 w-7">
                <AvatarFallback className="text-xs">{initials}</AvatarFallback>
              </Avatar>
              <span className="text-sm hidden sm:block">{user?.name}</span>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="sm:hidden cursor-pointer"
                onClick={() => navigate('/organizations')}
              >
                Organizations
              </DropdownMenuItem>
              <DropdownMenuItem
                className="sm:hidden cursor-pointer"
                onClick={() => navigate('/my-tasks')}
              >
                My Tasks
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => void handleLogout()}
                className="text-destructive focus:text-destructive cursor-pointer"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
