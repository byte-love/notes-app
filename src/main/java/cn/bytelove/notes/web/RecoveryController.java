package cn.bytelove.notes.web;

import cn.bytelove.notes.repo.AppUserRepository;
import cn.bytelove.notes.security.AccountSessions;
import cn.bytelove.notes.service.ContactChannel;
import cn.bytelove.notes.service.ContactCodes;
import cn.bytelove.notes.service.VerifiedContacts;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

@Controller
public class RecoveryController {
    private final ContactCodes codes;
    private final VerifiedContacts contacts;
    private final AppUserRepository users;
    private final AccountSessions sessions;
    private record Ticket(UUID id, ContactChannel channel, String masked) implements java.io.Serializable {}

    public RecoveryController(ContactCodes codes, VerifiedContacts contacts, AppUserRepository users, AccountSessions sessions) {
        this.codes = codes; this.contacts = contacts; this.users = users; this.sessions = sessions;
    }
    private boolean binding(HttpServletRequest request) { return request.getServletPath().startsWith("/account/"); }
    private String route(boolean bind) { return bind ? "/account/contacts" : "/recover"; }
    private Ticket ticket(HttpSession session, boolean bind) { return (Ticket)session.getAttribute(route(bind)); }
    private String redirect(boolean bind, ContactChannel channel, boolean verify) {
        return "redirect:" + route(bind) + "?channel=" + channel.name() + (verify ? "&step=verify" : "");
    }

    @GetMapping({"/recover", "/account/contacts"})
    public String page(@RequestParam(defaultValue="EMAIL") ContactChannel channel, @RequestParam(defaultValue="") String step,
                       HttpServletRequest req, Authentication auth, Model model) {
        boolean bind = binding(req);
        boolean phoneAvailable = codes.available(ContactChannel.PHONE);
        if (channel == ContactChannel.PHONE && !phoneAvailable) return redirect(bind, ContactChannel.EMAIL, false);
        Ticket ticket = ticket(req.getSession(), bind);
        model.addAttribute("binding", bind);
        model.addAttribute("route", route(bind));
        model.addAttribute("channel", channel.name());
        model.addAttribute("phoneAvailable", phoneAvailable);
        model.addAttribute("available", codes.available(channel));
        model.addAttribute("verify", "verify".equals(step) && ticket != null && ticket.channel() == channel);
        model.addAttribute("masked", ticket == null ? "" : ticket.masked());
        if (bind) {
            var user = users.findByUsername(auth.getName()).orElseThrow();
            model.addAttribute("boundContact", channel.masked(channel.contact(user)));
        }
        return "recovery";
    }

    @PostMapping("/account/contacts/email/unbind")
    public String unbindEmail(@RequestParam String password, @RequestParam long revision,
                              Authentication auth, RedirectAttributes flash) {
        try {
            contacts.unbindEmail(auth.getName(), revision, password);
            flash.addFlashAttribute("emailNotice", "邮箱已解绑。");
        } catch (IllegalArgumentException ex) {
            flash.addFlashAttribute("emailProblem", ex.getMessage());
        }
        return "redirect:/settings#account-recovery";
    }

    @PostMapping({"/recover/send", "/account/contacts/send"})
    public String send(@RequestParam ContactChannel channel, @RequestParam String address,
                       @RequestParam(defaultValue="") String password, Authentication auth,
                       HttpServletRequest req, RedirectAttributes flash) {
        boolean bind = binding(req);
        try {
            String target = channel.normalize(address);
            if (!codes.available(channel)) throw new IllegalArgumentException("这个渠道尚未开通。");
            var user = bind ? contacts.authenticatedOwner(auth.getName(), password) : contacts.owner(channel,target).orElse(null);
            var session = req.getSession();
            Ticket previous = ticket(session, bind);
            var id = codes.issue(channel,target,req.getRemoteAddr(),user,bind,previous == null ? null : previous.id());
            session.setAttribute(route(bind), new Ticket(id, channel, channel.masked(target)));
            return redirect(bind,channel,true);
        } catch (IllegalArgumentException ex) {
            flash.addFlashAttribute("problem", ex.getMessage());
            return redirect(bind,channel,false);
        }
    }

    @PostMapping({"/recover/verify", "/account/contacts/verify"})
    public String verify(@RequestParam String code, @RequestParam(defaultValue="") String password,
                         @RequestParam(defaultValue="") String confirm, Authentication auth, HttpServletRequest req,
                         RedirectAttributes flash) {
        boolean bind = binding(req);
        var session = req.getSession();
        var ticket = ticket(session,bind);
        if (ticket == null) {
            flash.addFlashAttribute("problem","请先获取验证码。");
            return "redirect:" + route(bind);
        }
        try {
            if (!bind && !password.equals(confirm)) throw new IllegalArgumentException("两次输入的密码不一致。");
            if (!bind && !password.isEmpty() && (password.length() < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72))
                throw new IllegalArgumentException("新密码至少 8 个字符，最多 72 字节。");
            var proof = codes.consume(ticket.id(),code.strip(),bind);
            String name = contacts.complete(proof, bind ? auth.getName() : null,password);
            session.removeAttribute(route(bind));
            if (!bind && !password.isEmpty()) {
                sessions.revoke(name);
                flash.addFlashAttribute("resetUsername", name);
                return "redirect:/login";
            }
            flash.addFlashAttribute("notice", bind ? "绑定成功。" : "你的用户名是 " + name + "。");
            return redirect(bind,ticket.channel(),false);
        } catch (DataIntegrityViolationException conflict) {
            flash.addFlashAttribute("problem", "这个联系方式已绑定其他账号。");
            return redirect(bind,ticket.channel(),false);
        } catch (IllegalArgumentException ex) {
            flash.addFlashAttribute("problem", ex.getMessage());
            return redirect(bind,ticket.channel(),true);
        }
    }
}
