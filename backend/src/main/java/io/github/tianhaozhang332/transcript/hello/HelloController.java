package io.github.tianhaozhang332.transcript.hello;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HelloController {
    @GetMapping("/hello")
    public String greeting(
            @RequestParam(required = false) String name
    ) {
        return name == null? "Hello!" : "Hello, " + name ;
    }

}
