import type { Request, Response } from 'express';
import { requireCurrentUser } from '../../shared/http/async-handler.js';
import { parseWithSchema } from '../../shared/http/validate.middleware.js';
import type { InvitationFacade } from './invitation.facade.js';
import {
  acceptInvitationBodySchema,
  createInvitationBodySchema,
  invitationIdParamsSchema,
  projectIdForInviteParamsSchema,
  projectInvitationParamsSchema,
  verifyInvitationQuerySchema,
} from './invitation.validator.js';

export class InvitationController {
  public constructor(private readonly invitationFacade: InvitationFacade) {}

  public listForProject = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdForInviteParamsSchema, req.params);
    const invitations = await this.invitationFacade.listProjectInvitations(id, user.id);
    res.status(200).json({ invitations });
  };

  public createForProject = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdForInviteParamsSchema, req.params);
    const body = parseWithSchema(createInvitationBodySchema, req.body);
    const invitation = await this.invitationFacade.createInvitation(id, user, body);
    res.status(201).json(invitation);
  };

  public resendForProject = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id, invitationId } = parseWithSchema(projectInvitationParamsSchema, req.params);
    const invitation = await this.invitationFacade.resendInvitation(id, invitationId, user);
    res.status(200).json(invitation);
  };

  public revokeForProject = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id, invitationId } = parseWithSchema(projectInvitationParamsSchema, req.params);
    await this.invitationFacade.revokeInvitation(id, invitationId, user.id);
    res.sendStatus(204);
  };

  public verify = async (req: Request, res: Response): Promise<void> => {
    const { token } = parseWithSchema(verifyInvitationQuerySchema, req.query);
    const result = await this.invitationFacade.verifyByToken(token);
    res.status(200).json(result);
  };

  public listMine = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const invitations = await this.invitationFacade.listMyInvitations(user);
    res.status(200).json({ invitations });
  };

  public acceptByToken = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { token } = parseWithSchema(acceptInvitationBodySchema, req.body);
    const result = await this.invitationFacade.acceptByToken(token, user);
    res.status(200).json(result);
  };

  public acceptById = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { invitationId } = parseWithSchema(invitationIdParamsSchema, req.params);
    const result = await this.invitationFacade.acceptById(invitationId, user);
    res.status(200).json(result);
  };

  public declineById = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { invitationId } = parseWithSchema(invitationIdParamsSchema, req.params);
    await this.invitationFacade.declineById(invitationId, user);
    res.sendStatus(204);
  };
}

