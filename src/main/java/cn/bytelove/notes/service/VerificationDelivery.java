package cn.bytelove.notes.service;

public interface VerificationDelivery {
    boolean available(ContactChannel channel);
    void send(ContactChannel channel, String recipient, String code);
}
