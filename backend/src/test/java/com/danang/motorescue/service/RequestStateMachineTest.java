package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.danang.motorescue.web.ApiException;
import org.junit.jupiter.api.Test;

class RequestStateMachineTest {
    private final RequestStateMachine machine = new RequestStateMachine();

    @Test
    void providerCompletesWorkWithoutAnExtraCustomerConfirmation() {
        assertThat(machine.next("provider", "repairing", "request_completion"))
                .isEqualTo("completed");
        assertThatThrownBy(() -> machine.next("provider", "awaiting_completion", "confirm_completion"))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void providerReportsArrivalAndCustomerCanDisputeIt() {
        assertThat(machine.next("provider", "en_route", "request_arrival")).isEqualTo("diagnosing");
        assertThat(machine.next("customer", "diagnosing", "reject_arrival")).isEqualTo("en_route");
        assertThatThrownBy(() -> machine.next("provider", "en_route", "start_diagnosis"))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void customerCanStillRespondToLegacyConfirmationStates() {
        assertThat(machine.next("customer", "awaiting_arrival_confirmation", "confirm_arrival"))
                .isEqualTo("diagnosing");
        assertThat(machine.next("customer", "awaiting_arrival_confirmation", "reject_arrival"))
                .isEqualTo("en_route");
        assertThat(machine.next("customer", "awaiting_completion", "confirm_completion"))
                .isEqualTo("completed");
    }

    @Test
    void rejectsActionsFromWrongStateOrRole() {
        assertThatThrownBy(() -> machine.next("customer", "searching", "confirm_completion"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> machine.next("admin", "assigned", "start_trip"))
                .isInstanceOf(ApiException.class);
    }
}
