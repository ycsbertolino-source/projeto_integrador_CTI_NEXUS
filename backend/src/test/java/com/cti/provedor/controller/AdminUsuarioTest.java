package com.cti.provedor.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Admin edita nome, e-mail e função; e o login trava depois de 5 senhas erradas. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:admin;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "app.jwt.secret=segredo-de-teste-com-mais-de-32-caracteres-ok",
        "app.admin.email=admin@teste.local",
        "app.admin.senha=Admin12345"
})
@AutoConfigureMockMvc
class AdminUsuarioTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    private String login(String email, String senha) throws Exception {
        String corpo = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"senha\":\"" + senha + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(corpo).get("token").asText();
    }

    private long idDe(String admin, String email) throws Exception {
        JsonNode lista = json.readTree(mvc.perform(get("/api/admin/usuarios").header("Authorization", admin))
                .andReturn().getResponse().getContentAsString());
        for (JsonNode u : lista) if (u.get("email").asText().equals(email)) return u.get("id").asLong();
        throw new AssertionError("usuário não encontrado: " + email);
    }

    @Test
    void adminEditaNomeEmailEFuncao() throws Exception {
        String admin = login("admin@teste.local", "Admin12345");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"Caio\",\"email\":\"caio@teste.local\",\"senha\":\"Original1\"}"))
                .andExpect(status().isCreated());
        long idCaio = idDe(admin, "caio@teste.local");
        long idAdmin = idDe(admin, "admin@teste.local");

        mvc.perform(put("/api/admin/usuarios/" + idCaio).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"Caio Lima\",\"email\":\"Caio.Lima@Teste.local\",\"perfil\":\"ADMIN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nome").value("Caio Lima"))
                .andExpect(jsonPath("$.email").value("caio.lima@teste.local"))
                .andExpect(jsonPath("$.perfil").value("ADMIN"));

        // e-mail de outra pessoa -> 409
        mvc.perform(put("/api/admin/usuarios/" + idCaio).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"Caio\",\"email\":\"admin@teste.local\",\"perfil\":\"USER\"}"))
                .andExpect(status().isConflict());

        // o próprio admin pode trocar o nome, mas não a função nem o e-mail
        mvc.perform(put("/api/admin/usuarios/" + idAdmin).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"Chefe\",\"email\":\"admin@teste.local\",\"perfil\":\"ADMIN\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.nome").value("Chefe"));
        mvc.perform(put("/api/admin/usuarios/" + idAdmin).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"Chefe\",\"email\":\"admin@teste.local\",\"perfil\":\"USER\"}"))
                .andExpect(status().isBadRequest());

        // dados inválidos -> 400 com o campo
        mvc.perform(put("/api/admin/usuarios/" + idCaio).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"\",\"email\":\"nao-e-email\",\"perfil\":\"USER\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void loginTravaDepoisDeCincoSenhasErradas() throws Exception {
        String admin = login("admin@teste.local", "Admin12345");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nome\":\"Dani\",\"email\":\"dani@teste.local\",\"senha\":\"Original1\"}"))
                .andExpect(status().isCreated());
        mvc.perform(patch("/api/admin/usuarios/" + idDe(admin, "dani@teste.local") + "/status")
                        .header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"APROVADO\"}"))
                .andExpect(status().isOk());

        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"dani@teste.local\",\"senha\":\"errada123\"}"))
                    .andExpect(status().isUnauthorized());
        }
        // agora nem a senha certa entra
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"dani@teste.local\",\"senha\":\"Original1\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.erro").value("Muitas tentativas de login. Tente de novo em 15 minuto(s)."));
    }
}
