package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.AppUser;
import java.util.Locale;

public enum ContactChannel {
    EMAIL, PHONE;

    public String normalize(String input) {
        String value = input.strip();
        if (this == EMAIL) {
            value = value.toLowerCase(Locale.ROOT);
            if (value.length() > 254 || !value.matches("[a-z0-9_+%-]+(?:[.][a-z0-9_+%-]+)*@[a-z0-9-]+(?:[.][a-z0-9-]+)+"))
                throw new IllegalArgumentException("请填写一个有效的邮箱地址。");
        } else {
            value = value.replace(" ", "").replace("-", "");
            if (value.startsWith("+86")) value = value.substring(3);
            if (!value.matches("1[3-9][0-9]{9}"))
                throw new IllegalArgumentException("请填写 11 位中国大陆手机号。");
            value = "+86" + value;
        }
        return value;
    }

    public String masked(String value) {
        if (value == null) return "尚未绑定";
        if (this == EMAIL) return value.substring(0, 1) + "***" + value.substring(value.indexOf('@'));
        return value.substring(3, 6) + "****" + value.substring(value.length() - 4);
    }

    public String contact(AppUser user) {
        return this == EMAIL ? user.getVerifiedEmail() : user.getVerifiedPhone();
    }
}
