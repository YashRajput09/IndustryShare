import bcrypt from "bcryptjs";
import User from "../user/user.model.js";

import type {
  RegisterInput,
  LoginInput,
} from "./auth.validation.js";

export const registerService = async (
  data: RegisterInput
) => {
  const { fullName, email, password, phoneNumber } = data;

  const existingUser = await User.findOne({ email });

  if (existingUser) {
    return null;
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const user = await User.create({
    fullName,
    email,
    password: hashedPassword,
    phoneNumber,
  });

  return user;
};

export const loginService = async (
  data: LoginInput
) => {
  const { email, password } = data;

  const user = await User.findOne({ email })
    .select("+password");

  if (!user || !user.isActive) {
    return null;
  }

  const isPasswordValid = await bcrypt.compare(
    password,
    user.password
  );

  if (!isPasswordValid) {
    return null;
  }

  user.lastLogin = new Date();

  await user.save();

  return user;
};