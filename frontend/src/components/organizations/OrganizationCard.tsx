import { Link } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatRelative } from '@/utils/date';
import type { Organization } from '@/types';
import { ArrowRight, Building2 } from 'lucide-react';

interface Props {
  organization: Organization;
}

const OrganizationCard = ({ organization }: Props) => {
  const roleLabel =
    organization.role_label.charAt(0).toUpperCase() + organization.role_label.slice(1);

  return (
    <Link to={`/orgs/${organization.id}/projects`} className="block h-full">
      <Card className="hover:shadow-md transition-shadow cursor-pointer h-full flex flex-col">
        <CardHeader className="flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
              <CardTitle className="text-base leading-snug truncate">{organization.name}</CardTitle>
            </div>

            <Badge
              variant={organization.role_label === 'owner' ? 'default' : 'secondary'}
              className="text-xs shrink-0"
            >
              {roleLabel}
            </Badge>
          </div>

          {organization.description && (
            <CardDescription className="line-clamp-2 text-sm mt-1">
              {organization.description}
            </CardDescription>
          )}
        </CardHeader>

        <CardFooter className="flex justify-between text-xs text-muted-foreground">
          <span>Created {formatRelative(organization.created_at)}</span>
          <ArrowRight className="h-4 w-4" />
        </CardFooter>
      </Card>
    </Link>
  );
};

export default OrganizationCard;

