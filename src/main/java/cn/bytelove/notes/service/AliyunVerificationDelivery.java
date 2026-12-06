package cn.bytelove.notes.service;

import com.aliyuncs.DefaultAcsClient;
import com.aliyuncs.dm.model.v20151123.SingleSendMailRequest;
import com.aliyuncs.dysmsapi.model.v20170525.SendSmsRequest;
import com.aliyuncs.exceptions.ClientException;
import com.aliyuncs.http.MethodType;
import com.aliyuncs.http.ProtocolType;
import com.aliyuncs.profile.DefaultProfile;
import jakarta.annotation.PreDestroy;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class AliyunVerificationDelivery implements VerificationDelivery {
    private final DefaultAcsClient client;
    private final String sender, sign, template;

    public AliyunVerificationDelivery(Environment env) {
        var id = env.getProperty("NOTES_VERIFY_ACCESS_KEY_ID", "");
        var secret = env.getProperty("NOTES_VERIFY_ACCESS_KEY_SECRET", "");
        sender = env.getProperty("NOTES_VERIFY_EMAIL_FROM", "");
        sign = env.getProperty("NOTES_VERIFY_SMS_SIGN", "");
        template = env.getProperty("NOTES_VERIFY_SMS_TEMPLATE", "");
        client = id.isBlank() || secret.isBlank() ? null :
                new DefaultAcsClient(DefaultProfile.getProfile("cn-hangzhou", id, secret));
    }

    public boolean available(ContactChannel channel) {
        return client != null && (channel == ContactChannel.EMAIL ? !sender.isBlank() : !sign.isBlank() && !template.isBlank());
    }

    public void send(ContactChannel channel, String recipient, String code) {
        try {
            if (channel == ContactChannel.EMAIL) {
                var mail = new SingleSendMailRequest();
                mail.setSysEndpoint("dm.aliyuncs.com");
                mail.setSysProtocol(ProtocolType.HTTPS);
                mail.setSysMethod(MethodType.POST);
                mail.setSysReadTimeout(8000);
                mail.setAccountName(sender);
                mail.setAddressType(1);
                mail.setReplyToAddress(false);
                mail.setToAddress(recipient);
                mail.setSubject("byte-love 账号验证码");
                mail.setTextBody("本次账号验证的验证码为 " + code + "，10 分钟内有效。");
                client.getAcsResponse(mail, false, 0);
            } else {
                var sms = new SendSmsRequest();
                sms.setSysEndpoint("dysmsapi.aliyuncs.com");
                sms.setSysProtocol(ProtocolType.HTTPS);
                sms.setSysMethod(MethodType.POST);
                sms.setSysReadTimeout(8000);
                sms.setPhoneNumbers(recipient.substring(3));
                sms.setSignName(sign);
                sms.setTemplateCode(template);
                sms.setTemplateParam("{\"code\":\"" + code + "\"}");
                if (!"OK".equals(client.getAcsResponse(sms, false, 0).getCode()))
                    throw new IllegalStateException("短信暂时无法送达。");
            }
        } catch (ClientException ex) {
            throw new IllegalStateException("验证码暂时无法送达。");
        }
    }

    @PreDestroy
    public void close() {
        if (client != null) client.shutdown();
    }
}
