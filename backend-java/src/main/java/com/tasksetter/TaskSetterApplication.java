package com.tasksetter;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class TaskSetterApplication {

    public static void main(String[] args) {
        SpringApplication.run(TaskSetterApplication.class, args);
    }
}
