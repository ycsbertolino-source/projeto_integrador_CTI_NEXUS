package com.cti.provedor.controller;

import com.cti.provedor.dto.AuthDtos.RedefinirSenhaRequest;
import com.cti.provedor.dto.UsuarioDto;
import com.cti.provedor.model.PerfilUsuario;
import com.cti.provedor.model.StatusUsuario;
import com.cti.provedor.service.UsuarioService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** GET lista os usuários; PUT edita; PATCH aprova, bloqueia ou redefine a senha. */
@RestController
@RequestMapping("/api/admin/usuarios")  // só ADMIN entra (SecurityConfig)
public class AdminUsuarioController {

    public record AlterarStatusRequest(
            @NotNull(message = "Informe o status") StatusUsuario status) {}  // { "status": "APROVADO" }

    public record EditarUsuarioRequest(  // { "nome": "...", "email": "...", "perfil": "USER" }
            @NotBlank(message = "Informe o nome") @Size(max = 120, message = "Nome com no máximo 120 caracteres") String nome,
            @NotBlank(message = "Informe o e-mail") @Email(message = "E-mail inválido")
            @Size(max = 160, message = "E-mail com no máximo 160 caracteres") String email,
            @NotNull(message = "Informe a função") PerfilUsuario perfil) {}

    private final UsuarioService service;

    public AdminUsuarioController(UsuarioService service) {
        this.service = service;
    }

    @GetMapping  // GET /api/admin/usuarios?status=PENDENTE (opcional)
    public List<UsuarioDto> listar(@RequestParam(required = false) StatusUsuario status) {
        return service.listar(status);
    }

    @PutMapping("/{id}")  // edita nome, e-mail e função
    public UsuarioDto editar(@PathVariable Long id, @Valid @RequestBody EditarUsuarioRequest req,
                             Authentication authentication) {
        return service.editar(id, req.nome(), req.email(), req.perfil(), service.atual(authentication));
    }

    @PatchMapping("/{id}/status")
    public UsuarioDto alterarStatus(@PathVariable Long id, @Valid @RequestBody AlterarStatusRequest req,
                                    Authentication authentication) {
        return service.alterarStatus(id, req.status(), service.atual(authentication));
    }

    @PatchMapping("/{id}/senha")  // { "novaSenha": "..." } -> para quem esqueceu a senha
    public UsuarioDto redefinirSenha(@PathVariable Long id, @Valid @RequestBody RedefinirSenhaRequest req,
                                     Authentication authentication) {
        return service.redefinirSenha(id, req.novaSenha(), service.atual(authentication));
    }
}
