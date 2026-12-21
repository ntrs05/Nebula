// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const { login } = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock('../module', () => ({ authService: () => ({ login }) }));
vi.mock('./GoogleSignIn', () => ({ GoogleSignIn: () => null }));

afterEach(cleanup);

it('xóa lỗi của từng ô khi giá trị hợp lệ và vẫn kiểm tra lại khi gửi', () => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><LoginPage /></MemoryRouter>);

  const email = screen.getByLabelText('Email');
  const password = screen.getByLabelText('Mật khẩu', { exact: true });
  const submit = screen.getByRole('button', { name: 'Đăng nhập' });
  const emailError = 'Email không hợp lệ';
  const passwordError = 'Vui lòng nhập mật khẩu';

  fireEvent.change(email, { target: { value: 'sai' } });
  expect(screen.queryByText(emailError)).toBeNull();
  fireEvent.click(submit);
  expect(screen.getByText(emailError)).toBeTruthy();
  expect(screen.getByText(passwordError)).toBeTruthy();

  fireEvent.change(email, { target: { value: 'van-sai' } });
  expect(screen.getByText(emailError)).toBeTruthy();
  fireEvent.change(email, { target: { value: 'duy@example.com' } });
  expect(screen.queryByText(emailError)).toBeNull();
  expect(screen.getByText(passwordError)).toBeTruthy();

  fireEvent.change(password, { target: { value: 'mat-khau-thu' } });
  expect(screen.queryByText(passwordError)).toBeNull();
  fireEvent.change(email, { target: { value: 'sai' } });
  fireEvent.click(submit);
  expect(screen.getByText(emailError)).toBeTruthy();
  expect(login).not.toHaveBeenCalled();
});
