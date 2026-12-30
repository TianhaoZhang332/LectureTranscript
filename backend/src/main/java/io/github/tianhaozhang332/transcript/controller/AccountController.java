package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.AccountDto;
import io.github.tianhaozhang332.transcript.model.InviteDto;
import io.github.tianhaozhang332.transcript.service.AccountService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AccountController {
  private final AccountService accounts;

  public AccountController(AccountService accounts) {
    this.accounts = accounts;
  }

  public record Registration(String username, String password, String inviteCode) {}

  @GetMapping("/auth/csrf")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void csrf() {
    // Spring Security's SPA handler writes the XSRF-TOKEN cookie.
  }

  @PostMapping("/auth/register")
  @ResponseStatus(HttpStatus.CREATED)
  public void register(@RequestBody Registration request) {
    accounts.register(request.username(), request.password(), request.inviteCode());
  }

  @GetMapping("/auth/me")
  public AccountDto me(Authentication auth) {
    boolean admin = auth.getAuthorities().stream().anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
    return new AccountDto(auth.getName(), admin);
  }

  @PostMapping("/admin/invites")
  @ResponseStatus(HttpStatus.CREATED)
  public InviteDto invite(Authentication auth) {
    return accounts.invite(auth.getName());
  }
}
