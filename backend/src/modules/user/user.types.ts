export type PlatformRole = "user" | "super_admin";

export interface IUser {
  fullName: string;
  email: string;
  password: string;
  phoneNumber?: string;
  profileImage?: string;
  role: PlatformRole;
  isVerified: boolean;
  isActive: boolean;
  tokensValidFrom?: number;
  lastLogin?: Date;
  createdAt: Date;
  updatedAt: Date;
}