export interface AcpRegistryUrlAuthAction {
  readonly elicitationId: string;
  readonly url: string;
  readonly message: string;
  readonly createdAt?: string;
  readonly expiresAt?: string;
}
