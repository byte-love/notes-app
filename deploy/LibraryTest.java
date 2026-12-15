package cn.bytelove.notes.service;

import java.util.List;

public class LibraryTest {
    public static void main(String[] args) {
        check("PROJECT", "项目", "学科智能体", List.of(), List.of("AI"), List.of("面试","AI"));
        check("NOTE", "AI 应用开发", "Python", List.of(), List.of(), List.of("AI"));
        check("NOTE", "数学", "函数", List.of("重点","面试"), List.of("重点"), List.of("重点","面试"));
        check("BAGU", "后端", "Redis", List.of(), List.of("Redis"), List.of("八股","面试","Redis"));
        check("ALGO", "算法", "排序", List.of(), List.of(), List.of("算法"));
        check("NOTE", "随记", "Mail & Graph", List.of(), List.of(), List.of());
        check("NOTE", "随记", "LLM面试复习", List.of("C++"), List.of(), List.of("C++","面试","AI"));
        System.out.println("PASS library labels");
    }
    private static void check(String kind, String category, String title, List<String> manual,
                              List<String> auto, List<String> expected) {
        List<String> result = LibraryService.labelsFor(kind, category, title, manual, auto);
        if (!expected.equals(result)) throw new AssertionError(title + " " + result);
    }
}
